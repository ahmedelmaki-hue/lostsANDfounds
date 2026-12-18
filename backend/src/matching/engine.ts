import { env } from '../config.js';
import { db, downloadPhoto, must } from '../lib/supabase.js';
import { aiEnabled, type ImageInput } from '../ai/claude.js';
import { extractAttributes } from '../ai/extract.js';
import { differentKind, NOTIFY_THRESHOLD, reasonsJson, SHOW_THRESHOLD, weightedScore } from './weightedScore.js';
import { publicMatch } from './publicMatch.js';
import type { CandidateContext, ScoredCandidate } from './types.js';
import { getReportRow, getReportRows, toMatchable } from '../services/reports.js';
import { notify } from '../services/notify.js';
import { notificationText } from '../services/notificationText.js';
import { isNoPhotoCategory } from '../lib/privacy.js';

/** Open reports compared per run. Scoring costs no AI call, so this only guards against runaway
 *  queries; with a small number, nearer reports would silently push the right one out. */
const MAX_CANDIDATES = 500;

/**
 * Hybrid matching pipeline (proposal, section 8)
 *   1. analyseReport  – Claude Haiku extracts the item's attributes from photos + text,
 *                       once per report.
 *   2. findMatches    – SQL/PostGIS narrows candidates by distance and time, same category first
 *                       → the backend computes the weighted match score from the stored
 *                         attributes (matching/weightedScore.ts) and the explanation
 *                         from the factors that matched.
 *                       → 80+ : probable match, both users are notified;
 *                         50-79: shown as a lower-confidence suggestion, no notification;
 *                         <50  : not stored.
 * The system proposes; the users decide.
 */

export async function analyseReport(reportId: string): Promise<void> {
  const report = await getReportRow(reportId);
  if (!report) return;

  if (!aiEnabled()) {
    await db().from('reports').update({ ai_status: 'skipped', ai_error: 'ANTHROPIC_API_KEY not configured' }).eq('id', reportId);
    return;
  }

  // Photos of identity documents or cash are not sent to the external AI service.
  const images: ImageInput[] = [];
  if (!isNoPhotoCategory(report.category)) {
    for (const path of report.photos.slice(0, 3)) {
      const img = await downloadPhoto(path);
      if (img) images.push(img);
    }
  }

  try {
    const attrs = await extractAttributes(report, images);
    await db().from('reports').update({ ai_status: 'done', ai_attributes: attrs, ai_error: null }).eq('id', reportId);
    // The photos may show an ID card or a bank card: hidden from others until a moderator looks, also
    // when the report was approved before the analysis ended. Never again once a moderator said fine.
    if (attrs.contains_sensitive_document && images.length && !report.photo_check) {
      const { error } = await db().from('reports').update({ photo_check: 'hidden' }).eq('id', reportId).is('photo_check', null);
      if (error) console.error(`[ai] photo check for ${reportId}:`, error.message); // before migration 0021
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(`[ai] extraction failed for ${reportId}:`, msg);
    await db().from('reports').update({ ai_status: 'failed', ai_error: msg.slice(0, 500) }).eq('id', reportId);
  }
}

export async function scoreCandidatesForReport(reportId: string): Promise<{ source: ReturnType<typeof toMatchable>; scored: ScoredCandidate[] } | null> {
  const cfg = env();
  const row = await getReportRow(reportId);
  if (!row) return null;
  const source = toMatchable(row);

  const cands = must(
    await db().rpc('match_candidates', {
      p_report_id: reportId,
      p_max_km: cfg.MATCH_MAX_KM,
      p_days_before: cfg.MATCH_DAYS_BEFORE,
      p_days_after: cfg.MATCH_DAYS_AFTER,
      p_limit: MAX_CANDIDATES,
    }),
  ) as { id: string; distance_km: number | null; day_gap: number }[];
  if (!cands.length) return { source, scored: [] };
  if (cands.length >= MAX_CANDIDATES) console.warn(`[match] ${reportId}: more than ${MAX_CANDIDATES} candidates, the last ones were not compared`);

  const rows = new Map((await getReportRows(cands.map((c) => c.id))).map((r) => [r.id, r]));
  const contexts: CandidateContext[] = cands
    .filter((c) => rows.has(c.id))
    .map((c) => ({ report: toMatchable(rows.get(c.id)!), distanceKm: c.distance_km, dayGap: c.day_gap }))
    // A different kind of item (a modem for a lost screen) is not a candidate at all.
    .filter((c) => !differentKind(source, c.report));

  const opts = { radiusKm: cfg.MATCH_MAX_KM, maxDays: cfg.MATCH_DAYS_AFTER };
  const scored = contexts.map((c): ScoredCandidate => {
    const ctx = { distanceKm: c.distanceKm, dayGap: c.dayGap };
    const w = weightedScore(source, c.report, ctx, opts);
    return {
      ...c,
      filterScore: w.score,
      aiScore: null, // the AI extracts attributes; it does not score pairs
      score: w.score,
      reasons: reasonsJson(w, ctx),
    };
  });
  scored.sort((a, b) => b.score - a.score);
  return { source, scored };
}

export async function findMatches(reportId: string): Promise<number> {
  const row = await getReportRow(reportId);
  if (!row || !['approved', 'matched'].includes(row.status)) return 0;

  const res = await scoreCandidatesForReport(reportId);
  if (!res) return 0;
  let created = 0;

  const known = new Map<string, { id: string; status: string; score: number; answered: boolean }>();
  const mine = row.type === 'lost' ? 'lost_report_id' : 'found_report_id';
  const theirs = row.type === 'lost' ? 'found_report_id' : 'lost_report_id';
  for (const m of must(await db().from('matches').select('*').eq(mine, row.id)) as Record<string, any>[]) {
    known.set(m[theirs], { id: m.id, status: m.status, score: Number(m.score), answered: Boolean(m.lost_dismissed || m.found_dismissed) });
  }

  for (const c of res.scored) {
    const lostId = row.type === 'lost' ? row.id : c.report.id;
    const foundId = row.type === 'found' ? row.id : c.report.id;

    const existing = known.get(c.report.id);
    if (existing) {
      // Keep a suggestion's score current (e.g. after an edit); never resurrect a dismissed
      // match or touch one the users acted on. A suggestion that fell below 50 is removed, unless
      // one side said "not mine": without the row it could come back to them as a new match.
      if (existing.status === 'suggested') {
        if (c.score < SHOW_THRESHOLD && existing.answered) continue;
        if (c.score < SHOW_THRESHOLD) await db().from('matches').delete().eq('id', existing.id);
        else if (c.score !== existing.score) await db().from('matches').update({ score: c.score, filter_score: c.filterScore, ai_score: null, reasons: c.reasons }).eq('id', existing.id);
      }
      continue;
    }
    if (c.score < SHOW_THRESHOLD) continue;

    const { data: inserted, error } = await db()
      .from('matches')
      .insert({
        lost_report_id: lostId,
        found_report_id: foundId,
        score: c.score,
        filter_score: c.filterScore,
        ai_score: c.aiScore,
        distance_km: c.distanceKm == null ? null : Math.round(c.distanceKm * 100) / 100,
        day_gap: c.dayGap,
        reasons: c.reasons,
      })
      .select('id')
      .single();
    if (error || !inserted) {
      console.error('[match] insert failed:', error?.message);
      continue;
    }
    created++;
    // 50-79: a lower-confidence suggestion, visible in the report without a notification.
    if (c.score < NOTIFY_THRESHOLD) continue;

    const [lost, found] = await getReportRows([lostId, foundId]).then((rs) => [
      rs.find((r) => r.id === lostId)!,
      rs.find((r) => r.id === foundId)!,
    ]);
    const stored = { score: c.score, ai_score: null, day_gap: c.dayGap, reasons: c.reasons };
    const pct = (own: typeof lost, other: typeof lost) => Math.round(publicMatch(stored, own, other, env().MATCH_MAX_KM).score);
    await Promise.all([
      notify(lost.user_id, {
        type: 'match',
        text: notificationText.matchForLost({ title: found.title, city: found.city ?? null, pct: pct(lost, found) }),
        data: { match_id: inserted.id, report_id: lost.id, other_report_id: found.id },
      }),
      notify(found.user_id, {
        type: 'match',
        text: notificationText.matchForFound({ title: found.title, pct: pct(found, lost) }),
        data: { match_id: inserted.id, report_id: found.id, other_report_id: lost.id },
      }),
    ]);
  }
  return created;
}
