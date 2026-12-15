import { normalizeColor, sharesCategory, tokenize } from './filterScore.js';
import type { MatchableReport } from './types.js';

/**
 * Match score of the proposal (section 8.2): Claude Haiku only extracts each report's
 * attributes; the score is computed here with fixed weights, so the same two reports
 * always get the same score and every point can be explained.
 *
 *   category  0.30   same kind of item = 1, same category but another kind = 0.5
 *   colour    0.20   same main colour = 1, similar shade = 0.5
 *   brand     0.15   equal = 1, unknown on one side = 0.5, different = 0
 *   distance  0.15   1 within 500 m, linear to 0 at the search radius
 *   time      0.10   1 on the same day, decreasing with the days between
 *   marks     0.10   share of distinguishing marks found in both
 *
 * A factor that cannot be measured (no location, no date, marks kept private in the
 * smart search) is left out and the remaining weights are scaled up to 100%.
 */
export const WEIGHTS = { category: 0.3, colour: 0.2, brand: 0.15, distance: 0.15, time: 0.1, marks: 0.1 } as const;
export type Factor = keyof typeof WEIGHTS;

/** Proposal thresholds: 80+ is a probable match (both users notified); 50-79 is shown
 *  as a lower-confidence suggestion without a notification; below 50 is not shown. */
export const NOTIFY_THRESHOLD = 80;
export const SHOW_THRESHOLD = 50;

export interface WeightedOptions {
  /** Search radius in km (distance factor reaches 0 there). */
  radiusKm: number;
  /** Days after which the time factor reaches 0. */
  maxDays: number;
  /** Factors to leave out (e.g. 'marks' in the smart search, where they are private). */
  skip?: Factor[];
}

export interface WeightedScore {
  score: number; // 0..100
  /** Each factor that was measured, 0..1. */
  factors: Partial<Record<Factor, number>>;
}

// ---------------------------------------------------------------------------
// Kind of item: the AI's item_type ("Samsung TV screen", "4G LTE modem", "wallet").
// ---------------------------------------------------------------------------

const KIND_SYNONYMS: Record<string, string> = {
  notebook: 'laptop', macbook: 'laptop', ultrabook: 'laptop',
  smartphone: 'phone', cellphone: 'phone', mobile: 'phone', iphone: 'phone', handset: 'phone',
  purse: 'wallet', cardholder: 'wallet',
  router: 'modem', mifi: 'modem', hotspot: 'modem', dongle: 'modem',
  television: 'tv', monitor: 'screen', display: 'screen',
  key: 'keys', keychain: 'keys', keyring: 'keys',
  handbag: 'bag', backpack: 'bag', schoolbag: 'bag', satchel: 'bag', suitcase: 'bag',
  earphones: 'earbuds', headphones: 'earbuds', airpods: 'earbuds',
  wristwatch: 'watch', smartwatch: 'watch', chronograph: 'watch', timepiece: 'watch', watches: 'watch',
  'ساعة': 'watch', 'ساعه': 'watch',
  spectacles: 'glasses', sunglasses: 'glasses', eyeglasses: 'glasses',
};

/** Words that describe the item but do not say what kind of item it is. */
const NOT_KIND = new Set([
  'black', 'white', 'gray', 'grey', 'silver', 'gold', 'red', 'blue', 'navy', 'green', 'brown', 'beige', 'yellow', 'orange', 'pink', 'purple',
  'dark', 'light', 'small', 'large', 'big', 'new', 'old', 'leather', 'plastic', 'metal', 'device', 'item', 'object', 'personal', 'electronic',
  '4g', 'lte', '5g', 'wireless', 'portable', 'gaming', 'smart',
  'men', 'mens', 'man', 'women', 'womens', 'woman', 'lady', 'ladies', 'kids', 'wrist', 'hand', 'يد',
  'analog', 'analogue', 'digital', 'automatic', 'quartz',
]);

/** One spelling per kind, so "glasses" and "sunglasses" or "earbuds" and "airpods" come out the same. */
function kindWord(raw: string): string {
  const single = (w: string) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);
  return single(KIND_SYNONYMS[raw] ?? KIND_SYNONYMS[single(raw)] ?? raw);
}

function kindTokens(r: MatchableReport): Set<string> {
  const type = r.ai_attributes?.item_type;
  if (!type) return new Set();
  const brand = (r.brand || r.ai_attributes?.brand || '').toLowerCase();
  const out = new Set<string>();
  for (const raw of tokenize(type)) {
    if (NOT_KIND.has(raw) || (brand && brand.includes(raw))) continue;
    out.add(kindWord(raw));
  }
  return out;
}

/**
 * Candidate filter on the kind of item: true when both reports name their kind (from the
 * AI extraction) and the kinds differ, e.g. a TV screen and a 4G modem. The proposal
 * narrows candidates by category before scoring; the extracted kind is that category at
 * a finer level. Without this, distance, time and colour alone would give a modem lying
 * next to a lost screen about 65%.
 */
export function differentKind(a: MatchableReport, b: MatchableReport): boolean {
  const ka = kindTokens(a);
  const kb = kindTokens(b);
  return ka.size > 0 && kb.size > 0 && categoryFactor(a, b) < 1;
}

export function categoryFactor(a: MatchableReport, b: MatchableReport): number {
  const ka = kindTokens(a);
  const kb = kindTokens(b);
  if (ka.size && kb.size) {
    let shared = 0;
    for (const t of ka) if (kb.has(t)) shared++;
    if (shared / Math.min(ka.size, kb.size) >= 0.5) return 1;
    return sharesCategory(a, b) ? 0.5 : 0;
  }
  // The kind of item is unknown on one side: the category alone decides.
  return sharesCategory(a, b) ? 1 : 0;
}

// ---------------------------------------------------------------------------
// Colour, brand, distance, time, marks
// ---------------------------------------------------------------------------

const SIMILAR_SHADES: [string, string][] = [
  ['black', 'navy'], ['blue', 'navy'], ['gray', 'silver'], ['white', 'beige'], ['brown', 'beige'],
  ['gold', 'yellow'], ['red', 'pink'], ['red', 'orange'], ['purple', 'pink'], ['gray', 'black'],
];

function colours(r: MatchableReport): Set<string> {
  const out = new Set<string>();
  for (const c of [r.color, ...(r.ai_attributes?.colors ?? [])]) {
    const n = normalizeColor(c);
    if (n) out.add(n);
  }
  return out;
}

export function colourFactor(a: MatchableReport, b: MatchableReport): number {
  const ca = colours(a);
  const cb = colours(b);
  if (!ca.size || !cb.size) return 0.5; // unknown on one side
  for (const c of ca) if (cb.has(c)) return 1;
  for (const [x, y] of SIMILAR_SHADES) if ((ca.has(x) && cb.has(y)) || (ca.has(y) && cb.has(x))) return 0.5;
  return 0;
}

const brandOf = (r: MatchableReport) => (r.brand || r.ai_attributes?.brand || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export function brandFactor(a: MatchableReport, b: MatchableReport): number {
  const ba = brandOf(a);
  const bb = brandOf(b);
  if (!ba || !bb) return 0.5;
  return ba === bb || ba.includes(bb) || bb.includes(ba) ? 1 : 0;
}

export function distanceFactor(km: number, radiusKm: number): number {
  if (km <= 0.5) return 1;
  return Math.max(0, 1 - (km - 0.5) / Math.max(0.5, radiusKm - 0.5));
}

export function timeFactor(dayGap: number, maxDays: number): number {
  return Math.max(0, 1 - Math.abs(dayGap) / Math.max(1, maxDays));
}

export function marksFactor(a: MatchableReport, b: MatchableReport): number {
  const ma = a.ai_attributes?.distinguishing_marks ?? [];
  const mb = b.ai_attributes?.distinguishing_marks ?? [];
  if (!ma.length || !mb.length) return 0.5; // nothing to compare
  const tb = mb.map((m) => tokenize(m));
  let shared = 0;
  for (const m of ma) {
    const t = tokenize(m);
    if (tb.some((o) => [...t].some((w) => w.length > 2 && o.has(w)))) shared++;
  }
  return shared / Math.max(ma.length, mb.length);
}

/** The weighted score of the proposal for one pair of reports. */
export function weightedScore(
  a: MatchableReport,
  b: MatchableReport,
  ctx: { distanceKm: number | null; dayGap: number | null },
  opts: WeightedOptions,
): WeightedScore {
  const skip = new Set(opts.skip ?? []);
  const factors: Partial<Record<Factor, number>> = {};
  if (!skip.has('category')) factors.category = categoryFactor(a, b);
  if (!skip.has('colour')) factors.colour = colourFactor(a, b);
  if (!skip.has('brand')) factors.brand = brandFactor(a, b);
  if (!skip.has('distance') && ctx.distanceKm != null) factors.distance = distanceFactor(ctx.distanceKm, opts.radiusKm);
  if (!skip.has('time') && ctx.dayGap != null) factors.time = timeFactor(ctx.dayGap, opts.maxDays);
  if (!skip.has('marks')) factors.marks = marksFactor(a, b);

  let sum = 0;
  let weight = 0;
  for (const [f, v] of Object.entries(factors) as [Factor, number][]) {
    sum += WEIGHTS[f] * v;
    weight += WEIGHTS[f];
  }
  const score = weight ? (100 * sum) / weight : 0;
  return { score: Math.round(score * 10) / 10, factors };
}

/** Stored in matches.reasons: the factors, so the app can explain the score in either language. */
export function reasonsJson(w: WeightedScore, ctx: { distanceKm: number | null; dayGap: number | null }): string {
  const round = (v: number) => Math.round(v * 100) / 100;
  return JSON.stringify({
    v: 2,
    factors: Object.fromEntries(Object.entries(w.factors).map(([k, v]) => [k, round(v as number)])),
    distance_km: ctx.distanceKm == null ? null : round(ctx.distanceKm),
    day_gap: ctx.dayGap,
  });
}

/** One short sentence from the factors, for apps that show reasons as text. */
export function reasonsText(w: WeightedScore, ctx: { distanceKm: number | null; dayGap: number | null }, lang: 'ar' | 'en'): string {
  const f = w.factors;
  const ar = lang === 'ar';
  const parts: string[] = [];
  if (f.category === 1) parts.push(ar ? 'نفس نوع الغرض' : 'same kind of item');
  else if (f.category === 0.5) parts.push(ar ? 'نفس الفئة' : 'same category');
  if (f.colour === 1) parts.push(ar ? 'نفس اللون' : 'same colour');
  else if (f.colour === 0.5) parts.push(ar ? 'لون قريب أو غير محدد' : 'similar or unknown colour');
  if (f.brand === 1) parts.push(ar ? 'نفس الماركة' : 'same brand');
  if (f.distance !== undefined && ctx.distanceKm != null) {
    parts.push(ctx.distanceKm < 1 ? (ar ? 'على بعد أقل من 1 كم' : 'less than 1 km apart') : ar ? `على بعد ${Math.round(ctx.distanceKm)} كم` : `${Math.round(ctx.distanceKm)} km apart`);
  }
  if (f.time !== undefined && ctx.dayGap != null) parts.push(ctx.dayGap === 0 ? (ar ? 'في نفس اليوم' : 'same day') : ar ? `بفارق ${Math.abs(ctx.dayGap)} يوم` : `${Math.abs(ctx.dayGap)} days apart`);
  if ((f.marks ?? 0) > 0.5) parts.push(ar ? 'علامات مشتركة' : 'shared marks');
  return parts.join(ar ? '، ' : ', ');
}
