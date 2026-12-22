import { db } from '../lib/supabase.js';
import { distanceKm } from '../lib/serviceArea.js';
import { aiEnabled } from '../ai/claude.js';
import { confirmDuplicate } from '../ai/duplicate.js';
import { differentKind, weightedScore } from '../matching/weightedScore.js';
import type { MatchableReport } from '../matching/types.js';
import { notify } from './notify.js';
import { notificationText } from './notificationText.js';
import { getReportRow, getReportRows, OPEN_STATUSES, toMatchable, type ReportRow } from './reports.js';

/**
 * Duplicate reports (proposal: "New reports are also checked against existing ones,
 * and likely duplicates are flagged for user confirmation or administrator review").
 *
 *  1. The same person posts the same item twice: the app asks before publishing
 *     (similarOwnReports), and the person decides.
 *  2. Two different people report the same item: after the analysis, a new report is
 *     compared with reports of the SAME type (duplicateScore). A very high score is
 *     checked by Claude Haiku (ai/duplicate.ts) and, if confirmed, stored for an
 *     administrator (table duplicate_candidates, migration 0012), who decides.
 * Nothing is merged or closed automatically.
 */

/** Weighted score from which two reports of different people may be the same item. The AI checks each
 *  pair before an administrator sees it (DUPLICATE_MIN_CONFIDENCE), so this can stay low: a brand given on
 *  one side only, or an item the AI named less precisely on one side, keeps a real duplicate near 70-75. */
export const DUPLICATE_SCORE = 70;
/** Without the AI, only a near-certain score is sent to the administrator. */
export const DUPLICATE_SCORE_NO_AI = 95;
export const DUPLICATE_MIN_CONFIDENCE = 0.7;
export const DUPLICATE_MAX_KM = 10;
export const DUPLICATE_MAX_DAYS = 14;
/** The person's own reports: a softer score, since they only see a question. */
export const OWN_SIMILAR_SCORE = 70;
const MAX_AI_CHECKS = 3;
/** "Column not found" from PostgREST and from Postgres. */
const MISSING_COLUMN = new Set(['PGRST204', '42703']);

const dayDiff = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000);

/** Score of two reports of the same type for duplicate detection; null when they cannot be the same item. */
export function duplicateScore(a: MatchableReport, b: MatchableReport): number | null {
  if (a.type !== b.type) return null;
  if (a.category !== b.category && a.category !== 'other' && b.category !== 'other') return null;
  if (differentKind(a, b)) return null;
  const days = Math.abs(dayDiff(a.event_date, b.event_date));
  if (days > DUPLICATE_MAX_DAYS) return null;
  const km = a.lat != null && a.lng != null && b.lat != null && b.lng != null ? distanceKm({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng }) : null;
  if (km != null && km > DUPLICATE_MAX_KM) return null;
  return weightedScore(a, b, { distanceKm: km, dayGap: days }, { radiusKm: DUPLICATE_MAX_KM, maxDays: DUPLICATE_MAX_DAYS }).score;
}

/** Reports of the same type that may describe the same item, best first. */
export function rankSimilar<T extends MatchableReport>(source: MatchableReport, others: T[], minScore: number): { report: T; score: number }[] {
  return others
    .filter((o) => o.id !== source.id)
    .map((o) => ({ report: o, score: duplicateScore(source, o) }))
    .filter((x): x is { report: T; score: number } => x.score != null && x.score >= minScore)
    .sort((x, y) => y.score - x.score);
}

/** Open reports of the same type and a compatible category, near the date of the source. */
async function sameTypeReports(source: MatchableReport, filter: { userId?: string; notUserId?: string; statuses: string[] }): Promise<ReportRow[]> {
  const from = new Date(Date.parse(source.event_date) - DUPLICATE_MAX_DAYS * 86_400_000).toISOString().slice(0, 10);
  const to = new Date(Date.parse(source.event_date) + DUPLICATE_MAX_DAYS * 86_400_000).toISOString().slice(0, 10);
  let q = db()
    .from('reports_public')
    .select('*')
    .eq('type', source.type)
    .in('status', filter.statuses)
    .gte('event_date', from)
    .lte('event_date', to)
    .limit(200);
  if (source.category !== 'other') q = q.in('category', [source.category, 'other']);
  if (filter.userId) q = q.eq('user_id', filter.userId);
  if (filter.notUserId) q = q.neq('user_id', filter.notUserId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as ReportRow[];
}

/** 1. Before publishing: the person's own open reports that look like the one being written. */
export async function similarOwnReports(userId: string, draft: Omit<MatchableReport, 'id'>): Promise<ReportRow[]> {
  const source: MatchableReport = { ...draft, id: '' };
  const mine = await sameTypeReports(source, { userId, statuses: ['pending', ...OPEN_STATUSES] });
  return rankSimilar(source, mine.map((r) => ({ ...toMatchable(r), row: r })), OWN_SIMILAR_SCORE)
    .slice(0, 3)
    .map((x) => x.report.row);
}

/** 2. After the analysis: possible duplicates from other people, checked by the AI, stored for an administrator. */
export async function findDuplicates(reportId: string): Promise<number> {
  const row = await getReportRow(reportId);
  if (!row || !OPEN_STATUSES.includes(row.status)) return 0;
  const source = toMatchable(row);
  const others = await sameTypeReports(source, { notUserId: row.user_id, statuses: OPEN_STATUSES });
  const ai = aiEnabled();
  const ranked = rankSimilar(
    source,
    others.map((r) => ({ ...toMatchable(r), row: r })),
    ai ? DUPLICATE_SCORE : DUPLICATE_SCORE_NO_AI,
  ).slice(0, MAX_AI_CHECKS);

  let flagged = 0;
  for (const { report: other, score } of ranked) {
    // The newer report is the one that may repeat the earlier.
    const [newer, older] = other.row.created_at > row.created_at ? [other.row, row] : [row, other.row];
    const { data: known, error } = await db()
      .from('duplicate_candidates')
      .select('id')
      .or(`and(report_id.eq.${newer.id},other_report_id.eq.${older.id}),and(report_id.eq.${older.id},other_report_id.eq.${newer.id})`)
      .limit(1);
    if (error) {
      // Before migration 0012 there is no table: nothing to store.
      console.warn('[duplicates] skipped:', error.message);
      return flagged;
    }
    if (known?.length) continue;

    let verdict: { confidence: number | null; reason: string | null; reason_ar: string | null } = { confidence: null, reason: null, reason_ar: null };
    if (ai) {
      try {
        const v = await confirmDuplicate(source, other);
        if (!v.is_duplicate || v.confidence < DUPLICATE_MIN_CONFIDENCE) continue;
        verdict = { confidence: v.confidence, reason: v.reason, reason_ar: v.reason_ar ?? null };
      } catch (e) {
        console.error('[duplicates] AI check failed:', e instanceof Error ? e.message : e);
        continue;
      }
    }
    const pair = { report_id: newer.id, other_report_id: older.id, score, ai_confidence: verdict.confidence, ai_reason: verdict.reason };
    let ins = await db().from('duplicate_candidates').insert({ ...pair, ai_reason_ar: verdict.reason_ar });
    // Before migration 0023 there is no Arabic column: keep the English reason.
    if (ins.error && MISSING_COLUMN.has(ins.error.code ?? '')) ins = await db().from('duplicate_candidates').insert(pair);
    if (ins.error && ins.error.code !== '23505') console.error('[duplicates] insert failed:', ins.error.message);
    else if (!ins.error) flagged++;
  }
  if (flagged) console.log(`[duplicates] ${reportId}: ${flagged} possible duplicate(s) for review`);
  return flagged;
}

/**
 * After a handover: a report still waiting for review as a possible duplicate of one of
 * the returned reports may be about the same item. Its owner is told so they can close it;
 * nothing is closed automatically (the administrator still decides).
 */
export async function tellPossibleDuplicatesAfterHandover(returnedIds: string[]): Promise<void> {
  if (!returnedIds.length) return;
  const list = returnedIds.join(',');
  const { data, error } = await db()
    .from('duplicate_candidates')
    .select('report_id, other_report_id')
    .eq('status', 'open')
    .or(`report_id.in.(${list}),other_report_id.in.(${list})`);
  if (error || !data?.length) return;
  const otherIds = [...new Set(data.flatMap((d) => [d.report_id as string, d.other_report_id as string]).filter((id) => !returnedIds.includes(id)))];
  const rows = (await getReportRows(otherIds)).filter((r) => OPEN_STATUSES.includes(r.status));
  await Promise.all(
    rows.map((r) =>
      notify(r.user_id, {
        type: 'status',
        text: notificationText.possibleDuplicateReturned({ title: r.title, type: r.type }),
        data: { report_id: r.id },
      }),
    ),
  );
}
