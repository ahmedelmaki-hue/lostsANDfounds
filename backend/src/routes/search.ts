import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db, downloadPhoto, must } from '../lib/supabase.js';
import { badRequest, HttpError } from '../lib/errors.js';
import { requireAuth, requireNotBlocked } from '../middleware/auth.js';
import { aiEnabled } from '../ai/claude.js';
import { smartSearchRank } from '../ai/smartSearch.js';
import { filterScore, haversineKm } from '../matching/filterScore.js';
import type { MatchableReport } from '../matching/types.js';
import { serializeReports, toMatchable, type ReportRow } from '../services/reports.js';
import { isNoPhotoCategory } from '../lib/privacy.js';

export const searchRouter = Router();

/** After this many answers the search stops asking and only ranks. */
export const MAX_ANSWERS = 3;
/** Results below this AI score are not shown: they share a colour or a date, not the item. */
export const MIN_SCORE = 50;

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
 * Narrows found reports with cheap filters, then asks Claude Haiku to rank the
 * shortlist and propose clarifying questions. Only public attributes are sent —
 * the finders' confidential verification details are never loaded here.
 */
searchRouter.post('/search/smart', requireAuth, requireNotBlocked, limiter, async (req, res) => {
  const body = SmartSearch.parse(req.body);
  const uid = req.user!.id;
  if (body.photo && !body.photo.startsWith(`${uid}/`)) throw badRequest('Invalid photo path');

  let query = db()
    .from('reports_public')
    .select('*')
    .eq('type', 'found')
    .in('status', ['approved', 'matched'])
    .neq('user_id', uid)
    .order('event_date', { ascending: false })
    .limit(60);
  if (body.category && body.category !== 'other') query = query.in('category', [body.category, 'other']);
  if (body.city) query = query.ilike('city', body.city.replace(/[%_,()\\*]/g, ' '));
  if (body.lost_date) {
    const from = new Date(Date.parse(body.lost_date) - 3 * 86_400_000).toISOString().slice(0, 10);
    query = query.gte('event_date', from);
  }
  const rows = must(await query) as ReportRow[];

  // Cheap pre-ranking so the AI only sees the 15 most promising candidates.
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
  const pre = rows
    .map((r) => {
      const m = toMatchable(r);
      const distanceKm = pseudo.lat != null && pseudo.lng != null && m.lat != null && m.lng != null ? haversineKm(pseudo.lat, pseudo.lng, m.lat, m.lng) : null;
      const dayGap = Math.round((Date.parse(m.event_date) - Date.parse(pseudo.event_date)) / 86_400_000);
      return { row: r, m, f: filterScore(pseudo, { report: m, distanceKm, dayGap: Math.max(0, dayGap) }, { maxKm: 50, daysBefore: 3, daysAfter: 90 }) };
    })
    .sort((a, b) => b.f.total - a.f.total)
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

  // Photos of official documents or cash are never sent to the AI.
  const image = body.photo && !isNoPhotoCategory(body.category) ? await downloadPhoto(body.photo) : null;
  let ranked;
  try {
    ranked = await smartSearchRank({
      text: body.text,
      image,
      answers: body.answers,
      candidates: pre.map((p) => p.m),
      mayAskQuestions: body.answers.length < MAX_ANSWERS,
    });
  } catch (e) {
    console.error('[smart-search] AI failed:', e);
    throw new HttpError(503, 'Smart search is temporarily unavailable. Please use the normal search.');
  }

  const byId = new Map(pre.map((p) => [p.row.id, p.row]));
  const keep = ranked.results.filter((r) => byId.has(r.id) && r.score >= MIN_SCORE).slice(0, 10);
  const items = new Map((await serializeReports(keep.map((k) => byId.get(k.id)!), uid)).map((s) => [s.id, s]));
  res.json({
    ai: true,
    // false = the attached photo does not show the item; the search used the text only.
    photo_relevant: ranked.photoRelevant,
    results: keep.map((k) => ({ score: Math.round(k.score), why: k.why, report: items.get(k.id) })),
    // Questions only help while there is something to tell apart.
    questions: keep.length ? ranked.questions : [],
    max_answers: MAX_ANSWERS,
  });
});
