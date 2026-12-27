import { describe, expect, it } from 'vitest';
import {
  brandFactor,
  categoryFactor,
  colourFactor,
  differentKind,
  distanceFactor,
  marksFactor,
  NOTIFY_THRESHOLD,
  reasonsJson,
  reasonsText,
  SHOW_THRESHOLD,
  timeFactor,
  weightedScore,
  WEIGHTS,
} from '../src/matching/weightedScore.js';
import type { MatchableReport } from '../src/matching/types.js';

const r = (o: Partial<MatchableReport> & { item?: string; colors?: string[]; aiBrand?: string | null; marks?: string[] }): MatchableReport =>
  ({
    id: o.id ?? 'x',
    type: o.type ?? 'lost',
    title: o.title ?? '',
    description: '',
    category: o.category ?? 'electronics',
    color: o.color ?? null,
    brand: o.brand ?? null,
    event_date: '2026-12-01',
    ai_attributes: o.item
      ? { item_type: o.item, category: o.category ?? 'electronics', colors: o.colors ?? [], brand: o.aiBrand ?? null, distinguishing_marks: o.marks ?? [] }
      : null,
  }) as unknown as MatchableReport;

const opts = { radiusKm: 25, maxDays: 45 };

describe('weights of the proposal', () => {
  it('add up to 100%', () => {
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });
  it('thresholds: 50 shown, 80 notified', () => {
    expect(SHOW_THRESHOLD).toBe(50);
    expect(NOTIFY_THRESHOLD).toBe(80);
  });
});

describe('factors', () => {
  it('category: same kind 1, same category another kind 0.5, other category 0', () => {
    const screen = r({ item: 'Samsung TV screen', aiBrand: 'Samsung' });
    expect(categoryFactor(screen, r({ item: 'TV screen' }))).toBe(1);
    expect(categoryFactor(r({ item: 'laptop' }), r({ item: 'notebook computer' }))).toBe(1); // synonym
    expect(categoryFactor(r({ item: 'laptop' }), r({ item: '4G LTE modem' }))).toBe(0.5);
    expect(categoryFactor(r({ item: 'wallet', category: 'wallet' }), r({ item: '4G LTE modem' }))).toBe(0);
  });
  it('colour: same 1, similar shade 0.5, different 0, unknown 0.5', () => {
    expect(colourFactor(r({ color: 'black' }), r({ color: 'أسود' }))).toBe(1);
    expect(colourFactor(r({ color: 'black' }), r({ color: 'navy' }))).toBe(0.5);
    // Dark blue is navy to one person and blue to another; plain blue is still only close to navy.
    for (const dark of ['dark blue', 'أزرق غامق', 'ازرق داكن']) for (const c of ['navy', 'blue', 'كحلي']) expect([dark, c, colourFactor(r({ color: dark }), r({ color: c }))]).toEqual([dark, c, 1]);
    expect(colourFactor(r({ color: 'blue' }), r({ color: 'navy' }))).toBe(0.5);
    expect(colourFactor(r({ color: 'dark blue' }), r({ color: 'red' }))).toBe(0);
    expect(colourFactor(r({ color: 'black' }), r({ color: 'red' }))).toBe(0);
    expect(colourFactor(r({}), r({ color: 'red' }))).toBe(0.5);
  });
  it('brand: equal 1, unknown 0.5, different 0', () => {
    expect(brandFactor(r({ brand: 'Samsung' }), r({ aiBrand: 'samsung', item: 'tv' }))).toBe(1);
    expect(brandFactor(r({ brand: 'Samsung' }), r({}))).toBe(0.5);
    expect(brandFactor(r({ brand: 'Samsung' }), r({ brand: 'LG' }))).toBe(0);
  });
  it('distance: 1 within 500 m, 0 at the radius', () => {
    expect(distanceFactor(0.3, 25)).toBe(1);
    expect(distanceFactor(25, 25)).toBe(0);
    expect(distanceFactor(12.75, 25)).toBeCloseTo(0.5);
  });
  it('time: 1 on the same day, decreasing', () => {
    expect(timeFactor(0, 45)).toBe(1);
    expect(timeFactor(45, 45)).toBe(0);
    expect(timeFactor(9, 45)).toBeCloseTo(0.8);
  });
});

describe('weightedScore', () => {
  const lostScreen = r({ type: 'lost', item: 'Samsung TV screen', color: 'black', brand: 'Samsung', colors: ['black'] });
  const foundScreen = r({ type: 'found', item: 'Samsung TV screen', color: 'black', brand: 'samsung', colors: ['black'] });
  const foundModem = r({ type: 'found', item: '4G LTE modem', color: 'black', brand: 'Huawei', colors: ['black'] });

  it('the same item nearby on the same day is a probable match (80+)', () => {
    const w = weightedScore(lostScreen, foundScreen, { distanceKm: 0.64, dayGap: 0 }, opts);
    expect(w.score).toBeGreaterThanOrEqual(NOTIFY_THRESHOLD);
  });
  it('another kind of item is not a candidate, even nearby, same day and same colour', () => {
    // The formula alone would give it ~65% (distance, time and colour), so it is filtered out first.
    expect(differentKind(lostScreen, foundModem)).toBe(true);
    expect(differentKind(lostScreen, foundScreen)).toBe(false);
    expect(weightedScore(lostScreen, { ...foundModem, brand: null, ai_attributes: { ...foundModem.ai_attributes!, brand: null } }, { distanceKm: 0.64, dayGap: 0 }, opts).score).toBeGreaterThan(SHOW_THRESHOLD);
  });
  it('an unknown kind does not exclude a candidate', () => {
    expect(differentKind(lostScreen, r({ type: 'found', color: 'black' }))).toBe(false);
  });
  it('is deterministic: the same pair always gets the same score', () => {
    const a = weightedScore(lostScreen, foundScreen, { distanceKm: 3, dayGap: 2 }, opts).score;
    const b = weightedScore(lostScreen, foundScreen, { distanceKm: 3, dayGap: 2 }, opts).score;
    expect(a).toBe(b);
  });
  it('leaves out what cannot be measured and rescales the rest', () => {
    const w = weightedScore(lostScreen, foundScreen, { distanceKm: null, dayGap: null }, { ...opts, skip: ['marks'] });
    expect(w.factors.distance).toBeUndefined();
    expect(w.factors.time).toBeUndefined();
    expect(w.factors.marks).toBeUndefined();
    expect(w.score).toBe(100); // category, colour and brand all match
  });
  it('explains itself from the factors, in both languages', () => {
    const ctx = { distanceKm: 0.64, dayGap: 0 };
    const w = weightedScore(lostScreen, foundScreen, ctx, opts);
    expect(reasonsText(w, ctx, 'ar')).toContain('نفس نوع الغرض');
    expect(reasonsText(w, ctx, 'en')).toContain('same colour');
    const json = JSON.parse(reasonsJson(w, ctx));
    expect(json.v).toBe(2);
    expect(json.factors.category).toBe(1);
  });
});

describe('one kind of item under several names', () => {
  const found = r({ type: 'found', item: 'wristwatch', category: 'electronics', color: 'فضي', colors: ['silver', 'blue'], marks: ['steel bracelet'] });

  it.each(['watch', 'wristwatch', 'wrist watch', "men's watch", 'smartwatch', 'hand watch', 'silver watches', 'ساعة يد'])('a wristwatch is compared with "%s"', (item) => {
    expect(differentKind(found, r({ item }))).toBe(false);
  });

  it('names that differ only by a synonym or a plural', () => {
    expect(differentKind(r({ item: 'glasses' }), r({ item: 'sunglasses' }))).toBe(false);
    expect(differentKind(r({ item: 'earbuds' }), r({ item: 'AirPods' }))).toBe(false);
    expect(differentKind(r({ item: 'key' }), r({ item: 'car keys' }))).toBe(false);
  });

  it('other items stay apart', () => {
    for (const item of ['phone', 'TV remote control', 'bracelet', 'laptop']) {
      expect(differentKind(found, r({ item })), item).toBe(true);
    }
  });

  it('a lost watch without a photo, filed under another category and in another colour, is a suggestion', () => {
    const lost = r({ item: 'watch', category: 'jewelry', color: 'black' });
    const score = weightedScore(found, lost, { distanceKm: 1, dayGap: 0 }, opts).score;
    expect(score).toBeGreaterThanOrEqual(SHOW_THRESHOLD);
  });
  it('two brands named on both sides: not shown, however near (Toyota and Kia keys scored 70)', () => {
    const toyota = r({ type: 'lost', item: 'car keys', category: 'keys', brand: 'Toyota' });
    const kia = r({ type: 'found', item: 'car keys', category: 'keys', brand: 'Kia' });
    const hyundai = r({ type: 'found', item: 'car keys', category: 'keys', brand: 'هيونداي' });
    expect(weightedScore(toyota, kia, { distanceKm: 0.5, dayGap: 0 }, opts).score).toBeLessThan(SHOW_THRESHOLD);
    expect(weightedScore(toyota, toyota, { distanceKm: 0.5, dayGap: 0 }, opts).score).toBeGreaterThanOrEqual(80);
    // A known brand in Arabic letters is that brand: هيونداي is not Toyota, and is Hyundai.
    expect(weightedScore(toyota, hyundai, { distanceKm: 0.5, dayGap: 0 }, opts).score).toBeLessThan(SHOW_THRESHOLD);
    expect(brandFactor(hyundai, r({ brand: 'Hyundai' }))).toBe(1);
    expect(brandFactor(r({ brand: 'سامسونج' }), r({ item: 'phone', aiBrand: 'SAMSUNG' }))).toBe(1);
    expect(brandFactor(r({ brand: 'ايفون' }), r({ brand: 'Apple' }))).toBe(1);
    // One the list does not know cannot be told apart by spelling: not a contradiction.
    expect(brandFactor(r({ brand: 'بودجر' }), r({ brand: 'Rolex' }))).toBe(0.5);
  });
});

describe('marks in two languages', () => {
  const m = (en: string[], ar?: string[]) => {
    const x = r({ item: 'watch', marks: en });
    if (ar) x.ai_attributes!.distinguishing_marks_ar = ar;
    return x;
  };
  it('a mark left in Arabic is compared with the Arabic of the other report', () => {
    expect(marksFactor(m(['calculator function'], ['آلة حاسبة']), m(['حاسبة'], ['حاسبة']))).toBe(1);
    expect(marksFactor(m(['حاسبة'], ['حاسبة']), m(['calculator function'], ['آلة حاسبة']))).toBe(1);
    expect(marksFactor(m(['cracked screen'], ['شاشة مشروخة']), m(['حاسبة'], ['حاسبة']))).toBe(0);
  });
  it('older reports have no Arabic list', () => {
    expect(marksFactor(m(['cracked screen']), m(['screen cracked at the top']))).toBe(1);
    expect(marksFactor(m(['cracked screen']), m(['حاسبة']))).toBe(0);
  });
});
