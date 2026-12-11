import { db } from '../lib/supabase.js';
import { analyseReport, findMatches } from './engine.js';
import { findDuplicates } from '../services/duplicates.js';

/**
 * Minimal in-process background queue. Report analysis and matching run
 * after the HTTP response is sent so that publishing a report stays fast.
 * Jobs are idempotent and pending work is recovered on start-up, so a
 * restart never loses a report. (A hosted queue can replace this later.)
 */

type Job = { kind: 'analyse'; reportId: string; thenMatch: boolean } | { kind: 'match'; reportId: string };

const queue: Job[] = [];
let running = false;

export function enqueueAnalysis(reportId: string, thenMatch: boolean) {
  queue.push({ kind: 'analyse', reportId, thenMatch });
  void drain();
}

export function enqueueMatching(reportId: string) {
  queue.push({ kind: 'match', reportId });
  void drain();
}

async function drain() {
  if (running) return;
  running = true;
  try {
    while (queue.length) {
      const job = queue.shift()!;
      const started = Date.now();
      try {
        if (job.kind === 'analyse') {
          await analyseReport(job.reportId);
          if (job.thenMatch) {
            await findMatches(job.reportId);
            await findDuplicates(job.reportId);
          }
        } else {
          const n = await findMatches(job.reportId);
          await findDuplicates(job.reportId);
          console.log(`[queue] matching ${job.reportId}: ${n} new match(es) in ${Date.now() - started} ms`);
        }
      } catch (e) {
        console.error(`[queue] ${job.kind} ${job.reportId} failed:`, e);
      }
    }
  } finally {
    running = false;
  }
}

const OPEN = ['approved', 'matched'];
/** A failed analysis (e.g. the AI service was down) is tried again after this long... */
export const RETRY_AFTER_MS = 6 * 3_600_000;
/** ...for reports up to this old. A failure records the time (updated_at), so each report is retried at most every 6 hours. */
export const RETRY_WINDOW_MS = 7 * 86_400_000;

/** A failure worth retrying: not a refusal by the model (the same input would be refused again). */
export function retryable(aiError: string | null): boolean {
  return !/declined/i.test(aiError ?? '');
}

/**
 * Re-enqueue reports whose analysis never finished (e.g. server restarted), and retry the
 * ones whose analysis failed (proposal 8.5: "if the API is unavailable, the report is still
 * saved and matched later"). Runs at start-up and every hour while the server is awake.
 */
export async function recoverPendingJobs() {
  const { data, error } = await db().from('reports').select('id, status').eq('ai_status', 'pending').limit(200);
  if (error) {
    console.error('[queue] recovery query failed:', error.message);
    return;
  }
  for (const r of data ?? []) enqueueAnalysis(r.id, OPEN.includes(r.status));
  if (data?.length) console.log(`[queue] recovered ${data.length} pending analysis job(s)`);

  const now = Date.now();
  const { data: failed, error: e2 } = await db()
    .from('reports')
    .select('id, status, ai_error')
    .eq('ai_status', 'failed')
    .lt('updated_at', new Date(now - RETRY_AFTER_MS).toISOString())
    .gt('created_at', new Date(now - RETRY_WINDOW_MS).toISOString())
    .limit(20);
  if (e2) return;
  const retry = (failed ?? []).filter((r) => retryable(r.ai_error) && !['rejected', 'closed'].includes(r.status));
  for (const r of retry) enqueueAnalysis(r.id, OPEN.includes(r.status));
  if (retry.length) console.log(`[queue] retrying ${retry.length} failed analysis job(s)`);
}

let timer: NodeJS.Timeout | null = null;
/** Hourly recovery while the server is awake (the free plan sleeps when idle; start-up covers that). */
export function startRecoveryTimer() {
  if (timer) return;
  timer = setInterval(() => void recoverPendingJobs(), 3_600_000);
  timer.unref();
}
