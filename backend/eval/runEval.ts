/**
 * Matching-engine evaluation (Precision / Recall / F1 / response time).
 *
 *   npm run eval                          # filters only (free, offline)
 *   npm run eval -- --mode hybrid         # needs ANTHROPIC_API_KEY (extracts attributes first)
 *   npm run eval -- --mode all            # filters, haiku, hybrid
 *   npm run eval -- --mode hybrid --offline  # weighted score on the user-entered fields only (no AI, no key)
 *
 * Approaches compared (proposal, section 6):
 *   filters – category/distance/time hard filters + keyword/filter score, no AI
 *   haiku   – Claude Haiku compares the two reports directly and returns a score
 *             (every opposite-type report, no pre-filtering)
 *   hybrid  – Claude Haiku extracts each report's attributes once, the hard filters
 *             select candidates, and the backend computes the weighted score
 *             (matching/weightedScore.ts) — the production pipeline.
 * A pair counts as predicted when its score reaches the "shown" threshold (50).
 */
import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { aiEnabled, aiModel } from '../src/ai/claude.js';
import { extractAttributes } from '../src/ai/extract.js';
import { aiScoreCandidates } from '../src/ai/score.js';
import { DEFAULT_FILTER_OPTIONS, dayGapBetween, filterScore, haversineKm, passesHardFilters } from '../src/matching/filterScore.js';
import { differentKind, SHOW_THRESHOLD, weightedScore } from '../src/matching/weightedScore.js';
import type { CandidateContext, MatchableReport } from '../src/matching/types.js';
import { foundReports, lostReports, reports, truePairs } from './dataset.js';

type Mode = 'filters' | 'haiku' | 'hybrid';
const args = process.argv.slice(2);
const modeArg = args[args.indexOf('--mode') + 1] ?? 'filters';
const modes: Mode[] = modeArg === 'all' ? ['filters', 'haiku', 'hybrid'] : [modeArg as Mode];
// The hybrid pipeline needs the extracted attributes; --extract forces it for the other modes too.
// --offline skips the extraction: the weighted score then uses only what users typed (a lower bound).
const offline = args.includes('--offline');
const doExtract = !offline && (args.includes('--extract') || modes.includes('hybrid'));

const FILTER_THRESHOLD = Number(process.env.EVAL_FILTER_THRESHOLD ?? 55);
// EVAL_THRESHOLD=80 measures the "notified" level instead of the "shown" one.
const THRESHOLD = Number(process.env.EVAL_THRESHOLD ?? SHOW_THRESHOLD);
const CHUNK = 15;

const truth = new Set(truePairs.map(([l, f]) => `${l}|${f}`));

function unfilteredContext(src: MatchableReport, other: MatchableReport): CandidateContext {
  const distanceKm = src.lat != null && other.lat != null ? haversineKm(src.lat, src.lng!, other.lat, other.lng!) : null;
  return { report: other, distanceKm, dayGap: dayGapBetween(src, other) };
}

async function predict(mode: Mode, lost: MatchableReport): Promise<{ pairs: string[]; ms: number; aiCalls: number }> {
  const t0 = performance.now();
  let aiCalls = 0;
  const found = foundReports();
  const candidates =
    mode === 'haiku'
      ? found.map((f) => unfilteredContext(lost, f))
      : found
          .map((f) => passesHardFilters(lost, f))
          .filter((c): c is CandidateContext => c !== null)
          // Hybrid, as in production: a different kind of item is not a candidate.
          .filter((c) => mode !== 'hybrid' || !differentKind(lost, c.report));

  const ai = new Map<string, { score: number }>();
  if (mode === 'haiku' && candidates.length) {
    for (let i = 0; i < candidates.length; i += CHUNK) {
      const res = await aiScoreCandidates(lost, candidates.slice(i, i + CHUNK));
      aiCalls++;
      res.forEach((v, k) => ai.set(k, v));
    }
  }

  const pairs: string[] = [];
  for (const c of candidates) {
    const score =
      mode === 'filters'
        ? filterScore(lost, c, DEFAULT_FILTER_OPTIONS).total
        : mode === 'haiku'
          ? ai.get(c.report.id)?.score ?? 0
          : weightedScore(lost, c.report, { distanceKm: c.distanceKm, dayGap: c.dayGap }, { radiusKm: DEFAULT_FILTER_OPTIONS.maxKm, maxDays: DEFAULT_FILTER_OPTIONS.daysAfter }).score;
    const thr = mode === 'filters' ? FILTER_THRESHOLD : THRESHOLD;
    if (score >= thr) pairs.push(`${lost.id}|${c.report.id}`);
  }
  return { pairs, ms: performance.now() - t0, aiCalls };
}

function metrics(predicted: Set<string>) {
  let tp = 0;
  for (const p of predicted) if (truth.has(p)) tp++;
  const fp = predicted.size - tp;
  const fn = truth.size - tp;
  const precision = predicted.size ? tp / predicted.size : 0;
  const recall = tp / truth.size;
  const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
  return { tp, fp, fn, precision, recall, f1 };
}

async function main() {
  console.log(`Dataset: ${reports.length} reports (${lostReports().length} lost, ${foundReports().length} found), ${truePairs.length} true pairs`);
  if (offline && modes.includes('haiku')) {
    console.error('--offline works with --mode filters or hybrid (haiku needs the API)');
    process.exit(1);
  }
  if (!offline && modes.some((m) => m !== 'filters') && !aiEnabled()) {
    console.error('AI modes need ANTHROPIC_API_KEY in backend/.env');
    process.exit(1);
  }

  if (doExtract) {
    console.log(`Extracting attributes with ${aiModel()} …`);
    for (const r of reports) r.ai_attributes = await extractAttributes(r, []);
  }

  const summary: Record<string, unknown>[] = [];
  for (const mode of modes) {
    const predicted = new Set<string>();
    const times: number[] = [];
    let aiCalls = 0;
    for (const lost of lostReports()) {
      const out = await predict(mode, lost);
      out.pairs.forEach((p) => predicted.add(p));
      times.push(out.ms);
      aiCalls += out.aiCalls;
    }
    // Hybrid: one extraction call per report (done once, before scoring), no AI call per pair.
    if (mode === 'hybrid') aiCalls = doExtract ? reports.length : 0;
    const m = metrics(predicted);
    const avg = times.reduce((a, b) => a + b, 0) / times.length;
    const p95 = [...times].sort((a, b) => a - b)[Math.floor(times.length * 0.95)];
    summary.push({
      mode: mode === 'hybrid' && offline ? 'hybrid (offline, no extraction)' : mode,
      precision: +m.precision.toFixed(3),
      recall: +m.recall.toFixed(3),
      f1: +m.f1.toFixed(3),
      tp: m.tp,
      fp: m.fp,
      fn: m.fn,
      avg_ms: Math.round(avg),
      p95_ms: Math.round(p95),
      ai_calls: aiCalls,
    });
    const misses = [...truth].filter((t) => !predicted.has(t));
    const wrong = [...predicted].filter((p) => !truth.has(p));
    if (misses.length) console.log(`  [${mode}] missed: ${misses.join(', ')}`);
    if (wrong.length) console.log(`  [${mode}] false positives: ${wrong.join(', ')}`);
  }

  console.table(summary);
  const file = `eval/results-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  writeFileSync(file, JSON.stringify({ model: aiModel(), threshold: THRESHOLD, filterThreshold: FILTER_THRESHOLD, extracted: doExtract, summary }, null, 2));
  console.log(`Saved ${file}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
