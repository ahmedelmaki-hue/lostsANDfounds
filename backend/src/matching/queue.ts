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

/** Re-enqueue reports whose analysis never finished (e.g. server restarted). */
export async function recoverPendingJobs() {
  const { data, error } = await db().from('reports').select('id, status').eq('ai_status', 'pending').limit(200);
  if (error) {
    console.error('[queue] recovery query failed:', error.message);
    return;
  }
  for (const r of data ?? []) enqueueAnalysis(r.id, r.status === 'approved');
  if (data?.length) console.log(`[queue] recovered ${data.length} pending analysis job(s)`);
}
