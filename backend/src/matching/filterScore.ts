import type { CandidateContext, MatchableReport } from './types.js';

/**
 * Keyword and filter similarity that needs no AI at all: the "filters only" baseline
 * of the evaluation, the smart search's pre-ranking, and its fallback when the AI is
 * unavailable. The match score itself is the proposal's weighted score
 * (weightedScore.ts). Also holds the shared colour / text helpers.
 */

// Colour normalisation, including common Arabic / Libyan wording.
const COLOR_SYNONYMS: Record<string, string> = {
  black: 'black', 'اسود': 'black', 'أسود': 'black', 'سوداء': 'black', 'سودا': 'black', 'كحلي': 'navy', navy: 'navy',
  white: 'white', 'ابيض': 'white', 'أبيض': 'white', 'بيضاء': 'white', 'بيضا': 'white',
  red: 'red', 'احمر': 'red', 'أحمر': 'red', 'حمراء': 'red', 'حمرا': 'red', maroon: 'red', burgundy: 'red',
  blue: 'blue', 'ازرق': 'blue', 'أزرق': 'blue', 'زرقاء': 'blue', 'زرقا': 'blue', 'سماوي': 'blue',
  green: 'green', 'اخضر': 'green', 'أخضر': 'green', 'خضراء': 'green', 'خضرا': 'green',
  brown: 'brown', 'بني': 'brown', 'بنية': 'brown', tan: 'brown', beige: 'beige', 'بيج': 'beige',
  gray: 'gray', grey: 'gray', 'رمادي': 'gray', 'رمادية': 'gray', 'رصاصي': 'gray', 'رصاصية': 'gray',
  gold: 'gold', golden: 'gold', 'ذهبي': 'gold', 'ذهبية': 'gold',
  silver: 'silver', 'فضي': 'silver', 'فضية': 'silver', silvery: 'silver',
  pink: 'pink', 'وردي': 'pink', 'وردية': 'pink', 'زهري': 'pink',
  yellow: 'yellow', 'اصفر': 'yellow', 'أصفر': 'yellow', 'صفراء': 'yellow', 'صفرا': 'yellow',
  // Libyan wording.
  'قهوي': 'brown', 'قهوية': 'brown', 'كحلة': 'navy', 'كحلية': 'navy', 'بمبي': 'pink', 'دهبي': 'gold', 'دهب': 'gold',
  'فضة': 'silver', 'عنابي': 'red', 'زيتي': 'green', 'رصاصي اللون': 'gray',
  orange: 'orange', 'برتقالي': 'orange', 'برتقالية': 'orange',
  purple: 'purple', 'بنفسجي': 'purple', 'بنفسجية': 'purple', violet: 'purple',
  // "Multicolour" from the app's colour list, and how the AI may phrase it.
  multicolor: 'multicolor', multicolour: 'multicolor', multicolored: 'multicolor', multicoloured: 'multicolor',
  'متعدد الألوان': 'multicolor', 'ملون': 'multicolor',
};

/** Is this one word a colour? */
export const isColour = (word: string): boolean => word in COLOR_SYNONYMS || Object.values(COLOR_SYNONYMS).includes(word);

export function normalizeColor(c: string | null | undefined): string | null {
  if (!c) return null;
  const k = c.trim().toLowerCase();
  if (COLOR_SYNONYMS[k]) return COLOR_SYNONYMS[k];
  // Whole words only: "titanium" is not tan and "multi-colored" is not red.
  const words = k.split(/[^\p{L}]+/u).map((w) => w.replace(/^ال/, ''));
  for (const w of words) if (COLOR_SYNONYMS[w]) return COLOR_SYNONYMS[w];
  return k;
}

function colorsOf(r: MatchableReport): Set<string> {
  const out = new Set<string>();
  const add = (c?: string | null) => {
    const n = normalizeColor(c);
    if (n) out.add(n);
  };
  add(r.color);
  r.ai_attributes?.colors?.forEach(add);
  return out;
}

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'in', 'on', 'at', 'with', 'my', 'is', 'was', 'it', 'i', 'to', 'near', 'lost', 'found',
  'في', 'من', 'على', 'عند', 'مع', 'و', 'او', 'أو', 'تم', 'ضاع', 'ضائع', 'لقيت', 'وجدت', 'مفقود',
]);

export function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .map((t) => t.replace(/^ال/, '')) // strip the Arabic definite article
      .filter((t) => t.length > 1 && !STOPWORDS.has(t)),
  );
}

function tokensOf(r: MatchableReport): Set<string> {
  const a = r.ai_attributes;
  const text = [
    r.title,
    r.description,
    r.brand ?? '',
    a?.item_type ?? '',
    a?.brand ?? '',
    a?.model ?? '',
    ...(a?.keywords_en ?? []),
    ...(a?.keywords_ar ?? []),
    ...(a?.distinguishing_marks ?? []),
  ].join(' ');
  return tokenize(text);
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter);
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function dayGapBetween(source: MatchableReport, other: MatchableReport): number {
  const lost = source.type === 'lost' ? source : other;
  const found = source.type === 'lost' ? other : source;
  return Math.round((Date.parse(found.event_date) - Date.parse(lost.event_date)) / 86_400_000);
}

export interface FilterOptions {
  maxKm: number;
  daysBefore: number;
  daysAfter: number;
}

export const DEFAULT_FILTER_OPTIONS: FilterOptions = { maxKm: 25, daysBefore: 3, daysAfter: 45 };

/**
 * Do the two reports fall in one category, as chosen by the person or as read by the AI?
 * People file the same item differently: a watch is "Electronics" to one and "Jewelry / Watch"
 * to another. The AI may follow the person, so two watches always count as one category.
 */
export function sharesCategory(a: MatchableReport, b: MatchableReport): boolean {
  const of = (r: MatchableReport) => [r.category, r.ai_attributes?.category].filter(Boolean);
  const isWatch = (r: MatchableReport) => /watch/i.test(r.ai_attributes?.item_type ?? '');
  return of(a).some((c) => of(b).includes(c)) || (isWatch(a) && isWatch(b));
}

/** In-memory candidate filter used by the evaluation: type, category, days and distance. The SQL
 *  match_candidates() (migration 0014) only ranks by category; the kind of item decides there. */
export function passesHardFilters(source: MatchableReport, other: MatchableReport, opts = DEFAULT_FILTER_OPTIONS): CandidateContext | null {
  if (source.id === other.id || source.type === other.type) return null;
  if (!sharesCategory(source, other) && source.category !== 'other' && other.category !== 'other') return null;
  const dayGap = dayGapBetween(source, other);
  if (dayGap < -opts.daysBefore || dayGap > opts.daysAfter) return null;
  let distanceKm: number | null = null;
  if (source.lat != null && source.lng != null && other.lat != null && other.lng != null) {
    distanceKm = haversineKm(source.lat, source.lng, other.lat, other.lng);
    if (distanceKm > opts.maxKm) return null;
  }
  return { report: other, distanceKm, dayGap };
}

export interface FilterBreakdown {
  distance: number;
  time: number;
  color: number;
  brand: number;
  text: number;
  total: number; // 0..100
}

/** Weighted similarity from location, time, colour, brand and shared words. */
export function filterScore(source: MatchableReport, cand: CandidateContext, opts = DEFAULT_FILTER_OPTIONS): FilterBreakdown {
  // Distance: full marks within 1 km, linear decay to 0 at maxKm, neutral if unknown.
  const distance = cand.distanceKm == null ? 0.5 : Math.max(0, 1 - Math.max(0, cand.distanceKm - 1) / Math.max(1, opts.maxKm - 1));

  // Time: found 0-2 days after loss is ideal; found *before* loss is suspicious.
  const g = cand.dayGap;
  const time = g < 0 ? Math.max(0, 0.6 + g * 0.2) : g <= 2 ? 1 : Math.max(0, 1 - (g - 2) / Math.max(1, opts.daysAfter - 2));

  // Colour: overlap of normalised colours, neutral if either side is unknown.
  const ca = colorsOf(source);
  const cb = colorsOf(cand.report);
  const color = !ca.size || !cb.size ? 0.5 : [...ca].some((c) => cb.has(c)) ? 1 : 0;

  // Brand: exact (case-insensitive) agreement, neutral if unknown.
  const ba = (source.brand || source.ai_attributes?.brand || '').trim().toLowerCase();
  const bb = (cand.report.brand || cand.report.ai_attributes?.brand || '').trim().toLowerCase();
  const brand = !ba || !bb ? 0.5 : ba === bb || ba.includes(bb) || bb.includes(ba) ? 1 : 0;

  // Text: Jaccard overlap of words + AI keywords (both languages), scaled since overlap is rarely high.
  const text = Math.min(1, jaccard(tokensOf(source), tokensOf(cand.report)) * 2.5);

  const total = 100 * (0.2 * distance + 0.15 * time + 0.2 * color + 0.1 * brand + 0.35 * text);
  return { distance, time, color, brand, text, total: Math.round(total * 100) / 100 };
}
