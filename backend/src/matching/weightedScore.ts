import { normalizeColor, sharesCategory, tokenize } from './filterScore.js';
import { compareDetails } from './itemDetails.js';
import { compareKinds } from './itemKind.js';
import { otherModel } from './itemModel.js';
import type { MatchableReport } from './types.js';

/**
 * Match score of the proposal (section 8.2): Claude Haiku only extracts each report's
 * attributes; the score is computed here with fixed weights, so the same two reports
 * always get the same score and every point can be explained.
 *
 *   category  0.30   same kind of item = 1, probably the same or only the same category = 0.5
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
  /** Both name a model, and not the same one. */
  otherModel?: boolean;
  /** Both give a detail, and not the same one: a man's wallet and a woman's. */
  otherDetail?: boolean;
}

// ---------------------------------------------------------------------------
// Kind of item (matching/itemKind.ts)
// ---------------------------------------------------------------------------

/**
 * Candidate filter on the kind of item: true when the pair cannot be the same thing, e.g. a TV
 * screen and a 4G modem. Without this, distance, time and colour alone would give a modem lying
 * next to a lost screen about 65%. The category decides only when the kind cannot be told:
 * people file the same thing differently.
 */
export function differentKind(a: MatchableReport, b: MatchableReport): boolean {
  const verdict = compareKinds(a, b);
  if (verdict !== 'unsure') return verdict === 'different';
  return !sharesCategory(a, b) && a.category !== 'other' && b.category !== 'other';
}

export function categoryFactor(a: MatchableReport, b: MatchableReport): number {
  const verdict = compareKinds(a, b);
  if (verdict === 'same') return 1;
  if (verdict === 'likely') return 0.5;
  if (!sharesCategory(a, b)) return 0;
  // Two names that do not say the same: half. No name on one side: the category alone decides.
  return a.ai_attributes?.item_type && b.ai_attributes?.item_type ? 0.5 : 1;
}

// ---------------------------------------------------------------------------
// Colour, brand, distance, time, marks
// ---------------------------------------------------------------------------

const SIMILAR_SHADES: [string, string][] = [
  ['black', 'navy'], ['blue', 'navy'], ['gray', 'silver'], ['white', 'beige'], ['brown', 'beige'],
  ['gold', 'yellow'], ['red', 'pink'], ['red', 'orange'], ['purple', 'pink'], ['gray', 'black'],
];

const DARK_BLUE = /(?:dark|deep|midnight)[ -]?blue|(?:[أا]زرق|زرقاء?)\s+(?:غامق|داكن)/i;

function colours(r: MatchableReport): Set<string> {
  const out = new Set<string>();
  for (const c of [r.color, ...(r.ai_attributes?.colors ?? [])]) {
    const n = normalizeColor(c);
    if (n) out.add(n);
    // Dark blue is what one person calls blue and another navy: it is the same as either.
    if (DARK_BLUE.test(c ?? '')) out.add('navy');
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

/** Brands common in Libya, in the ways they are written in Arabic: each is the same brand as its Latin name. */
const ARABIC_BRANDS: Record<string, string[]> = {
  hyundai: ['هيونداي', 'هيونداى', 'هونداي'],
  toyota: ['تويوتا', 'تيوتا'],
  kia: ['كيا'],
  nissan: ['نيسان'],
  honda: ['هوندا'],
  mercedes: ['مرسيدس', 'مرسيديس'],
  bmw: ['بيام', 'بيامدبليو', 'بياموه'],
  chevrolet: ['شفروليه', 'شيفروليه', 'شفرليت'],
  ford: ['فورد'],
  peugeot: ['بيجو'],
  renault: ['رينو'],
  volkswagen: ['فولكسفاجن', 'فولكس'],
  mitsubishi: ['ميتسوبيشي', 'متسوبيشي'],
  samsung: ['سامسونج', 'سامسونغ', 'سامسونق'],
  apple: ['ابل', 'آبل', 'أبل', 'ايفون', 'آيفون', 'أيفون', 'ايباد', 'آيباد'],
  huawei: ['هواوي', 'هواوى'],
  xiaomi: ['شاومي', 'شياومي', 'ريدمي'],
  oppo: ['اوبو', 'أوبو'],
  nokia: ['نوكيا'],
  infinix: ['انفينكس', 'إنفينكس'],
  tecno: ['تكنو', 'تيكنو'],
  lg: ['الجي', 'إلجي'],
  sony: ['سوني'],
  dell: ['ديل'],
  lenovo: ['لينوفو'],
  hp: ['اتشبي', 'اتشبى'],
  casio: ['كاسيو'],
  rolex: ['رولكس', 'روليكس'],
  rayban: ['ريبان', 'رايبان'],
  gucci: ['قوتشي', 'غوتشي', 'جوتشي'],
  adidas: ['اديداس', 'أديداس'],
  nike: ['نايك', 'نايكي'],
};
/** Brands the list knows, as {@link brandName} writes them. */
export const KNOWN_BRANDS = new Set(Object.keys(ARABIC_BRANDS));
const LATIN_OF = new Map(Object.entries(ARABIC_BRANDS).flatMap(([latin, forms]) => forms.map((f) => [f, latin] as const)));

/** Product lines that people, and sometimes the AI, give as the brand: a "Redmi Note 12" is a Xiaomi. */
const LINES: Record<string, string[]> = {
  apple: ['iphone', 'ipad', 'macbook', 'airpod', 'ايفون', 'آيفون', 'أيفون', 'ايباد', 'آيباد', 'ماكبوك', 'ايربود'],
  samsung: ['galaxy', 'جالكسي', 'جلاكسي', 'جالاكسي', 'قالاكسي', 'غالاكسي'],
  xiaomi: ['redmi', 'poco', 'ريدمي', 'بوكو'],
};
const MAKER_OF = Object.entries(LINES).flatMap(([maker, lines]) => lines.map((l) => [l, maker] as const));

/** One spelling for a brand: "هيونداي" is "hyundai", "iPhone 13" is "apple". */
export function brandName(brand: string): string {
  const b = brand.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  return LATIN_OF.get(b) ?? MAKER_OF.find(([line]) => b.startsWith(line))?.[1] ?? b;
}

/** The brand as the person wrote it and as the AI read it: "هيونداي" and "Hyundai" name one brand. */
function brands(r: MatchableReport): string[] {
  return [r.brand, r.ai_attributes?.brand]
    .map((b) => brandName(b ?? ''))
    .filter(Boolean);
}

export function brandFactor(a: MatchableReport, b: MatchableReport): number {
  const ba = brands(a);
  const bb = brands(b);
  if (!ba.length || !bb.length) return 0.5;
  if (ba.some((x) => bb.some((y) => x === y || x.includes(y) || y.includes(x)))) return 1;
  // One side only in Arabic letters and the other only in Latin: it cannot be told from the spelling.
  const arabic = (x: string) => /[\u0600-\u06ff]/.test(x);
  return ba.every(arabic) !== bb.every(arabic) && ba.some(arabic) !== bb.some(arabic) ? 0.5 : 0;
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
  // The AI sometimes leaves a mark in Arabic where English is asked for: that pair is compared in Arabic.
  const arabic = (m: string) => /[\u0600-\u06ff]/.test(m);
  const inArabic = (r: MatchableReport, i: number, m: string) => (arabic(m) ? m : (r.ai_attributes?.distinguishing_marks_ar?.[i] ?? m));
  const same = (m: string, i: number, n: string, j: number) => {
    const either = arabic(m) || arabic(n);
    const [x, y] = either ? [inArabic(a, i, m), inArabic(b, j, n)] : [m, n];
    const other = tokenize(y);
    return [...tokenize(x)].some((w) => w.length > 2 && other.has(w));
  };
  const shared = ma.filter((m, i) => mb.some((n, j) => same(m, i, n, j))).length;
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

  // Where the marks are private the model is too: then only the titles are read.
  const differ: Contradictions = { otherModel: otherModel(a, b, skip.has('marks')), otherDetail: compareDetails(a, b, skip.has('marks')).differ > 0 };
  return { score: combine(factors, differ), factors, ...(differ.otherModel && { otherModel: true }), ...(differ.otherDetail && { otherDetail: true }) };
}

/** Highest score of a pair whose brands are both known and differ. */
export const CONTRADICTED_MAX = SHOW_THRESHOLD - 1;
/** Highest score of a pair whose models differ: shown, since people mix models up, but nobody is notified. */
export const OTHER_MODEL_MAX = NOTIFY_THRESHOLD - 1;
/** Points off for a detail that differs. Nobody is notified then either, but it never hides a pair. */
export const OTHER_DETAIL_POINTS = 10;

export type Contradictions = Pick<WeightedScore, 'otherModel' | 'otherDetail'>;

/**
 * The measured factors as one score, 0..100. The same kind of item, near in place and time, reaches
 * about 60 on its own; a Toyota key and a Kia key, or a Samsung and an iPhone, are not one item though.
 * So when both reports name a brand and the brands differ, the pair stays below what is shown.
 * Not for colours: people get them wrong (a watch reported "black" was found and reported "silver").
 */
export function combine(factors: Partial<Record<Factor, number>>, differ: Contradictions = {}): number {
  let sum = 0;
  let weight = 0;
  for (const [f, v] of Object.entries(factors) as [Factor, number][]) {
    sum += WEIGHTS[f] * v;
    weight += WEIGHTS[f];
  }
  let score = weight ? Math.round((1000 * sum) / weight) / 10 : 0;
  if (factors.brand === 0) return Math.min(score, CONTRADICTED_MAX);
  if (differ.otherDetail) score = Math.max(Math.min(score - OTHER_DETAIL_POINTS, OTHER_MODEL_MAX), Math.min(score, SHOW_THRESHOLD));
  return differ.otherModel ? Math.min(score, OTHER_MODEL_MAX) : score;
}

/** Stored in matches.reasons: the factors, so the app can explain the score in either language. */
export function reasonsJson(w: WeightedScore, ctx: { distanceKm: number | null; dayGap: number | null }): string {
  const round = (v: number) => Math.round(v * 100) / 100;
  return JSON.stringify({
    v: 2,
    factors: Object.fromEntries(Object.entries(w.factors).map(([k, v]) => [k, round(v as number)])),
    distance_km: ctx.distanceKm == null ? null : round(ctx.distanceKm),
    day_gap: ctx.dayGap,
    ...(w.otherModel && { other_model: true }),
    ...(w.otherDetail && { other_detail: true }),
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
