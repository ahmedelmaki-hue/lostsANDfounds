import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db, downloadPhoto, must } from '../lib/supabase.js';
import { badRequest, HttpError } from '../lib/errors.js';
import { requireAuth, requireNotBlocked } from '../middleware/auth.js';
import { aiEnabled } from '../ai/claude.js';
import { askWhatItIs, saysWhatItIs, smartSearchUnderstand } from '../ai/smartSearch.js';
import { differentKind, reasonsText, SHOW_THRESHOLD, weightedScore } from '../matching/weightedScore.js';
import { parseLang } from '../services/notificationText.js';
import { filterScore, sharesCategory } from '../matching/filterScore.js';
import { closeness } from '../matching/itemDetails.js';
import { publicDistanceKm } from '../matching/publicMatch.js';
import { searchQuestions } from '../matching/searchQuestions.js';
import type { MatchableReport } from '../matching/types.js';
import { serializeReports, toMatchable, type ReportRow } from '../services/reports.js';
import { isNoPhotoCategory, isOwnPhoto } from '../lib/privacy.js';

export const searchRouter = Router();

/** After this many answers the search stops asking and only ranks. */
export const MAX_ANSWERS = 3;
/** Results below this AI score are not shown: they share a colour or a date, not the item. */
export const MIN_SCORE = SHOW_THRESHOLD;

const SmartSearch = z
  .object({
    text: z.string().trim().max(1000).default(''),
    photo: z.string().max(300).nullish(), // storage path uploaded by the user
    category: z.string().max(40).nullish(),
    city: z.string().max(60).nullish(),
    lost_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
    lat: z.number().nullish(),
    lng: z.number().nullish(),
    // Older apps may send more answers than the limit: keep the latest ones instead of failing.
    answers: z
      .array(z.object({ question: z.string().max(300), answer: z.string().max(300) }))
      .max(20)
      .default([])
      .transform((a) => a.slice(-MAX_ANSWERS)),
  })
  .refine((v) => v.text.length >= 3 || v.photo, { message: 'Describe the item or attach a photo' });

// AI calls cost money: limit each user to 20 smart searches per 10 minutes.
const limiter = rateLimit({
  windowMs: 10 * 60_000,
  limit: 20,
  keyGenerator: (req) => req.user?.id ?? 'anon',
  standardHeaders: 'draft-8',
  legacyHeaders: false,
});

/**
 * AI-assisted smart search (Could-have).
 * Claude Haiku reads what the person is looking for; the backend scores the found reports
 * and asks what would tell the results apart. No found report is sent to the AI, and the
 * finders' confidential verification details are never loaded here.
 */
searchRouter.post('/search/smart', requireAuth, requireNotBlocked, limiter, async (req, res) => {
  const body = SmartSearch.parse(req.body);
  const uid = req.user!.id;
  if (body.photo && !isOwnPhoto(uid, body.photo)) throw badRequest('Invalid photo path');

  let query = db()
    .from('reports_public')
    .select('*')
    .eq('type', 'found')
    .in('status', ['approved', 'matched'])
    .neq('user_id', uid)
    .order('event_date', { ascending: false })
    .limit(300);
  if (body.city) query = query.ilike('city', body.city.replace(/[%_,()\\*]/g, ' '));
  if (body.lost_date) {
    const from = new Date(Date.parse(body.lost_date) - 3 * 86_400_000).toISOString().slice(0, 10);
    query = query.gte('event_date', from);
  }
  const rows = must(await query) as ReportRow[];

  // Cheap ranking, used alone when the AI is off.
  const pseudo: MatchableReport = {
    id: 'query',
    type: 'lost',
    title: body.text,
    description: body.answers.map((a) => a.answer).join(' '),
    category: body.category ?? 'other',
    event_date: body.lost_date ?? new Date().toISOString().slice(0, 10),
    lat: body.lat,
    lng: body.lng,
  };
  const inCategory = (m: MatchableReport) => pseudo.category === 'other' || m.category === 'other' || sharesCategory(pseudo, m);
  const pre = rows
    .map((r) => {
      const m = toMatchable(r);
      const distanceKm = publicDistanceKm(pseudo, m);
      const dayGap = Math.round((Date.parse(m.event_date) - Date.parse(pseudo.event_date)) / 86_400_000);
      return { row: r, m, f: filterScore(pseudo, { report: m, distanceKm, dayGap: Math.max(0, dayGap) }, { maxKm: 50, daysBefore: 3, daysAfter: 90 }) };
    })
    // The chosen category first, but not only: the finder may have filed the same thing elsewhere.
    .sort((a, b) => Number(inCategory(b.m)) - Number(inCategory(a.m)) || b.f.total - a.f.total)
    .slice(0, 15);

  if (!pre.length) {
    res.json({ results: [], questions: [], ai: false });
    return;
  }

  if (!aiEnabled()) {
    // Degraded mode: keyword/filter ranking only.
    const items = await serializeReports(pre.map((p) => p.row), uid);
    res.json({
      ai: false,
      results: items.map((it, i) => ({ score: Math.round(pre[i].f.total), why: 'Keyword and filter similarity', report: it })),
      questions: [],
    });
    return;
  }

  // 1. Claude Haiku reads what the person is looking for.
  // Photos of official documents or cash are never sent to the AI.
  const image = body.photo && !isNoPhotoCategory(body.category) ? await downloadPhoto(body.photo) : null;
  let understood;
  try {
    understood = await smartSearchUnderstand({
      text: body.text,
      image,
      answers: body.answers,
    });
  } catch (e) {
    console.error('[smart-search] AI failed:', e);
    throw new HttpError(503, 'Smart search is temporarily unavailable. Please use the normal search.');
  }

  // 2. The backend scores EVERY candidate with the proposal's weighted formula.
  // Distinguishing marks of found items are private, so they are not part of this score;
  // distance and time count only when the person gave a place or a date.
  const q = understood.query;
  const lang = parseLang(req.headers['accept-language']) ?? (/[؀-ۿ]/.test(body.text) ? 'ar' : 'en');
  if (!saysWhatItIs(q, body.category)) {
    // Nothing says what to look for: ask, rather than show things that only share a colour.
    const questions = body.answers.length < MAX_ANSWERS ? [askWhatItIs(lang)] : [];
    res.json({ ai: true, photo_relevant: understood.photoRelevant, results: [], questions, max_answers: MAX_ANSWERS });
    return;
  }
  const wanted: MatchableReport = {
    ...pseudo,
    title: [body.text, ...body.answers.map((a) => a.answer)].join(' '), // may name a model
    category: body.category ?? q.category ?? 'other',
    color: q.colors[0] ?? null,
    brand: q.brand,
    ai_attributes: { item_type: q.item_type ?? '', keywords_en: q.keywords_en, category: (body.category ?? q.category ?? 'other') as never, colors: q.colors, brand: q.brand } as never,
  };
  const scored = rows
    .map((row) => toMatchable(row))
    .map((m, i) => ({ m, row: rows[i] }))
    // A different kind of item (a modem when looking for a laptop) is not a candidate.
    .filter(({ m }) => !differentKind(wanted, m))
    .map(({ m, row }) => {
      const distanceKm = publicDistanceKm(wanted, m); // never the exact place: the answer would give it away
      const dayGap = body.lost_date ? Math.round((Date.parse(m.event_date) - Date.parse(body.lost_date)) / 86_400_000) : null;
      const ctx = { distanceKm, dayGap };
      const w = weightedScore(wanted, m, ctx, { radiusKm: 25, maxDays: 45, skip: ['marks'] });
      return { m, row, w, ctx, close: closeness(wanted, m) };
    })
    .filter((s) => s.w.score >= MIN_SCORE)
    .sort((a, b) => b.w.score - a.w.score || b.close - a.close)
    .slice(0, 10);

  const items = new Map((await serializeReports(scored.map((s) => s.row), uid)).map((s) => [s.id, s]));
  res.json({
    ai: true,
    // false = the attached photo does not show the item; the search used the text only.
    photo_relevant: understood.photoRelevant,
    results: scored.map((s) => ({
      score: Math.round(s.w.score),
      factors: s.w.factors,
      why: reasonsText(s.w, s.ctx, lang),
      report: items.get(s.row.id),
    })),
    questions: searchQuestions(wanted, scored.map((s) => s.m), body.answers.map((a) => a.question), lang, MAX_ANSWERS - body.answers.length),
    max_answers: MAX_ANSWERS,
  });
});
