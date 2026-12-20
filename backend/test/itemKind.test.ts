import { describe, expect, it } from 'vitest';
import { compareKinds } from '../src/matching/itemKind.js';
import { brandFactor, differentKind, SHOW_THRESHOLD, weightedScore } from '../src/matching/weightedScore.js';
import { normalizeColor } from '../src/matching/filterScore.js';
import type { MatchableReport } from '../src/matching/types.js';
import { FILED_UNDER, SAME_THING } from './data/itemNames.js';

const mk = (item: string | null, o: { category?: string; keywords?: string[]; color?: string; brand?: string; aiBrand?: string } = {}) =>
  ({
    id: 'x', type: 'lost', title: '', description: '', category: o.category ?? 'other', color: o.color ?? null, brand: o.brand ?? null, event_date: '2026-12-15',
    ai_attributes: item === null ? null : { item_type: item, category: o.category ?? 'other', colors: [], brand: o.aiBrand ?? null, distinguishing_marks: [], keywords_en: o.keywords ?? [], keywords_ar: [] },
  }) as unknown as MatchableReport;

const pairs = <T>(list: T[]) => list.flatMap((a, i) => list.slice(i + 1).map((b) => [a, b] as const));

describe('no match is lost before it is scored', () => {
  it.each(Object.entries(SAME_THING))('%s: every name is compared with every other', (_kind, names) => {
    const lost = pairs(names).filter(([a, b]) => differentKind(mk(a), mk(b)));
    expect(lost).toEqual([]);
  });

  it.each(Object.entries(FILED_UNDER))('%s: the category each person picked does not matter', (kind, categories) => {
    const names = SAME_THING[kind];
    for (const [a, b] of pairs(categories)) expect(differentKind(mk(names[0], { category: a }), mk(names[1], { category: b })), `${a} / ${b}`).toBe(false);
  });

  it('a thing that is not in the list is left to the score', () => {
    // None of these words is in KINDS.
    for (const [a, b] of [['hair dryer', 'blow dryer'], ['electric scooter', 'e-scooter'], ['vape', 'electronic cigarette'], ['stethoscope', 'medical stethoscope'], ['oud', 'string instrument']]) {
      expect(differentKind(mk(a, { category: 'other' }), mk(b, { category: 'other' })), `${a} / ${b}`).toBe(false);
    }
  });

  it('names that share no word meet through the search words, even in two categories', () => {
    const a = mk('vape', { category: 'electronics', keywords: ['vape', 'electronic cigarette', 'e-cigarette'] });
    const b = mk('electronic cigarette', { category: 'other', keywords: ['cigarette', 'smoking', 'nicotine'] });
    expect(compareKinds(a, b)).toBe('likely');
    expect(differentKind(a, { ...b, category: 'jewelry' })).toBe(false);
  });

  it('a report the AI has not read yet is compared within its category', () => {
    expect(differentKind(mk(null, { category: 'jewelry' }), mk('watch', { category: 'jewelry' }))).toBe(false);
    expect(differentKind(mk(null, { category: 'jewelry' }), mk('wallet', { category: 'wallet' }))).toBe(true);
  });
});

describe('different things stay apart', () => {
  it('two names from different lines of the list', () => {
    const kinds = Object.entries(SAME_THING);
    const kept: string[] = [];
    for (const [[, as], [, bs]] of pairs(kinds)) for (const a of as) for (const b of bs) if (!differentKind(mk(a), mk(b))) kept.push(`${a} / ${b}`);
    expect(kept).toEqual([]); // "purse" is a wallet: in both lists it made a wallet and a handbag one kind
  });

  it('an unlisted thing whose search words never mention the other', () => {
    const dryer = mk('hair dryer', { keywords: ['hair dryer', 'blow dryer', 'philips', 'salon'] });
    const drill = mk('drill', { keywords: ['drill', 'power tool', 'bosch'] });
    expect(differentKind(dryer, drill)).toBe(true);
    expect(differentKind(dryer, mk('wallet', { keywords: ['wallet', 'leather', 'cards'] }))).toBe(true);
  });
});

describe('a difference in spelling does not cost points', () => {
  it('brand: what the AI read counts too', () => {
    expect(brandFactor(mk('watch', { brand: 'بودجر', aiBrand: 'Bugatti' }), mk('watch', { brand: 'Bugatti' }))).toBe(1);
    expect(brandFactor(mk('watch', { brand: 'كاسيو' }), mk('watch', { brand: 'Casio' }))).toBe(1); // a known brand in Arabic letters
    expect(brandFactor(mk('watch', { brand: 'Rolex' }), mk('watch', { brand: 'Casio' }))).toBe(0);
    expect(brandFactor(mk('watch', { brand: 'كاسيو' }), mk('watch', { brand: 'رولكس' }))).toBe(0);
  });
  it('colour: whole words, masculine and feminine', () => {
    expect(normalizeColor('titanium')).not.toBe('brown');
    expect(normalizeColor('multi-colored')).not.toBe('red');
    expect(normalizeColor('dark blue')).toBe('blue');
    expect(normalizeColor('سوداء')).toBe('black');
    expect(normalizeColor('فضية')).toBe('silver');
    expect(normalizeColor('أسود غامق')).toBe('black');
  });
  it("the watch that was missed: other category, colour and brand, no photo", () => {
    const found = { ...mk('wristwatch', { category: 'electronics', color: 'فضي', brand: 'بودجر', aiBrand: 'Bugatti' }), type: 'found' as const };
    const lost = mk('watch', { category: 'jewelry', color: 'black' });
    expect(differentKind(found, lost)).toBe(false);
    expect(weightedScore(found, lost, { distanceKm: 1, dayGap: 0 }, { radiusKm: 25, maxDays: 45 }).score).toBeGreaterThanOrEqual(SHOW_THRESHOLD);
  });
  it('car keys and house keys are two kinds; plain keys go with both', () => {
    for (const car of ['car keys', 'Toyota car key', 'car remote key', 'key fob'])
      for (const house of ['house keys', 'home keys', 'door key', 'apartment keys', 'office keys']) expect([car, house, differentKind(mk(car), mk(house))]).toEqual([car, house, true]);
    for (const k of ['car keys', 'house keys', 'keychain']) expect([k, differentKind(mk('keys'), mk(k))]).toEqual([k, false]);
    expect(differentKind(mk('car keys'), mk('car key'))).toBe(false);
    expect(differentKind(mk('house keys'), mk('door keys'))).toBe(false);
  });
  it('a wallet and a handbag are not one kind (the real-test pair that scored 72)', () => {
    expect(differentKind(mk('wallet'), mk('handbag'))).toBe(true);
    expect(differentKind(mk('purse'), mk('wallet'))).toBe(false);
  });
});
