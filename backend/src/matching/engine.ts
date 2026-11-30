import { env } from '../config.js';
import { db, downloadPhoto, must } from '../lib/supabase.js';
import { aiEnabled, type ImageInput } from '../ai/claude.js';
import { extractAttributes } from '../ai/extract.js';
import { aiScoreCandidates } from '../ai/score.js';
import { combineScores, filterScore } from './filterScore.js';
import type { CandidateContext, ScoredCandidate } from './types.js';
import { getReportRow, getReportRows, toMatchable } from '../services/reports.js';
import { notify } from '../services/notify.js';
import { isNoPhotoCategory } from '../lib/privacy.js';

/**
 * Hybrid matching pipeline
 *   1. analyseReport  – Claude Haiku extracts attributes from photos + text
 *   2. findMatches    – SQL/PostGIS narrows candidates by category, distance, time
 *                       → deterministic filter score
 *                       → Claude Haiku scores the remaining candidates
 *                       → weighted final score; matches above the threshold are
 *                         stored and both users are notified.
 * The AI proposes; users and administrators decide.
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
      p_limit: cfg.MATCH_MAX_CANDIDATES,
    }),
  ) as { id: string; distance_km: number | null; day_gap: number }[];
  if (!cands.length) return { source, scored: [] };

  const rows = new Map((await getReportRows(cands.map((c) => c.id))).map((r) => [r.id, r]));
  const contexts: CandidateContext[] = cands
    .filter((c) => rows.has(c.id))
    .map((c) => ({ report: toMatchable(rows.get(c.id)!), distanceKm: c.distance_km, dayGap: c.day_gap }));

  const opts = { maxKm: cfg.MATCH_MAX_KM, daysBefore: cfg.MATCH_DAYS_BEFORE, daysAfter: cfg.MATCH_DAYS_AFTER };
  let aiScores = new Map<string, { score: number; reason: string }>();
  if (aiEnabled()) {
    try {
      aiScores = await aiScoreCandidates(source, contexts);
    } catch (e) {
      console.error(`[ai] candidate scoring failed for ${reportId}; falling back to filter score:`, e instanceof Error ? e.message : e);
    }
  }

  const scored = contexts.map((c): ScoredCandidate => {
    const f = filterScore(source, c, opts);
    const ai = aiScores.get(c.report.id);
    return {
      ...c,
      filterScore: f.total,
      aiScore: ai?.score ?? null,
      score: combineScores(f.total, ai?.score ?? null, cfg.MATCH_WEIGHT_AI),
      reasons: ai?.reason ?? `Filter match: distance ${f.distance.toFixed(2)}, time ${f.time.toFixed(2)}, colour ${f.color}, text ${f.text.toFixed(2)}`,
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
  const threshold = env().MATCH_THRESHOLD;
  let created = 0;

  for (const c of res.scored.filter((s) => s.score >= threshold)) {
    const lostId = row.type === 'lost' ? row.id : c.report.id;
    const foundId = row.type === 'found' ? row.id : c.report.id;

    const { data: existing } = await db()
      .from('matches')
      .select('id, status')
      .eq('lost_report_id', lostId)
      .eq('found_report_id', foundId)
      .maybeSingle();
    if (existing) continue; // never resurrect a match the users dismissed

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

    const [lost, found] = await getReportRows([lostId, foundId]).then((rs) => [
      rs.find((r) => r.id === lostId)!,
      rs.find((r) => r.id === foundId)!,
    ]);
    const pct = Math.round(c.score);
    await Promise.all([
      notify(lost.user_id, {
        type: 'match',
        title: 'Possible match for your lost item',
        body: `"${found.title}" was found ${found.city ? `in ${found.city} ` : ''}— ${pct}% match. Review it in the app.`,
        data: { match_id: inserted.id, report_id: lost.id, other_report_id: found.id },
      }),
      notify(found.user_id, {
        type: 'match',
        title: 'Someone may be looking for the item you found',
        body: `Your found report "${found.title}" may match a lost report (${pct}%).`,
        data: { match_id: inserted.id, report_id: found.id, other_report_id: lost.id },
      }),
    ]);
  }
  return created;
}
