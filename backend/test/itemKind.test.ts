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
    for (const [a, b] of [['hair dryer', 'blow dryer'], ['electric scooter', 'e-scooter'], ['vape', 'electronic cigarette'], ['telescope', 'astronomical telescope'], ['oud', 'string instrument']]) {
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

describe('an accessory is not the thing it belongs to', () => {
  // [name, the thing it belongs to, another name of the accessory itself]
  const cases: [string, string, string][] = [
    ['iPhone charger', 'smartphone', 'charging cable'], ['iPhone charging cable', 'phone', 'charger'], ['iPhone cable', 'iPhone', 'charging cable'],
    ['charger for iPhone', 'smartphone', 'phone charger'], ['mobile charger', 'mobile phone', 'charger'], ['MacBook charger', 'laptop', 'laptop charger'],
    ['Samsung Galaxy charger', 'Galaxy S21', 'charger'], ['watch charger', 'smartwatch', 'charger'],
    ['phone case', 'smartphone', 'iPhone cover'], ['case for iPhone 13', 'iPhone 13', 'phone case'], ['iPad case', 'tablet', 'tablet cover'],
    ['laptop bag', 'laptop', 'laptop sleeve'], ['camera bag', 'camera', 'bag'], ['watch strap', 'wristwatch', 'watch band'],
    ['passport holder', 'passport', 'passport cover'], ['laptop mouse', 'laptop', 'wireless mouse'], ['PlayStation controller', 'game console', 'controller'],
    ['Galaxy Watch', 'Galaxy S21', 'smartwatch'], ['Galaxy Buds', 'Android phone', 'earbuds'],
  ];
  it.each(cases)('%s / %s', (name, owner, itself) => {
    // The AI's search words of an accessory name the thing it belongs to, as in real reports.
    const a = mk(name, { keywords: [name, owner, 'accessory'] });
    const b = mk(owner, { keywords: [owner, 'device', 'screen'] });
    expect([differentKind(a, b), differentKind(b, a), differentKind(mk(name), mk(owner))]).toEqual([true, true, true]);
    expect(compareKinds(mk(name), mk(itself))).toBe('same');
  });

  it('the search that showed a Samsung A54 for a white iPhone charger', () => {
    const wanted = mk('iPhone charger', { category: 'electronics', color: 'white' });
    const cable = mk('charging cable', { category: 'electronics', color: 'white', keywords: ['charging cable', 'lightning cable', 'iphone charger'] });
    const samsung = mk('smartphone', { category: 'phone', color: 'black', brand: 'Samsung', keywords: ['smartphone', 'samsung', 'galaxy a54'] });
    expect(differentKind(wanted, samsung)).toBe(true);
    expect(differentKind(wanted, cable)).toBe(false);
    expect(weightedScore(wanted, cable, { distanceKm: null, dayGap: null }, { radiusKm: 25, maxDays: 45, skip: ['marks'] }).score).toBeGreaterThanOrEqual(SHOW_THRESHOLD);
  });

  it('a thing whose name holds the name of another thing', () => {
    const apart: [string, string][] = [
      ['notebook', 'laptop'], ['security camera', 'camera'], ['television', 'iPhone screen'], ['VR headset', 'bluetooth headphones'], ['VR glasses', 'sunglasses'],
      ['tool bag', 'handbag'], ['toolbox', 'backpack'], ['graphics card', 'bank card'], ['wall clock', 'watch'], ['computer mouse', 'keyboard'], ['computer mouse', 'laptop'], ['contact lenses', 'camera lens'],
    ];
    for (const [a, b] of apart) expect([a, b, differentKind(mk(a), mk(b))]).toEqual([a, b, true]);
    // Seen in the test with real AI answers: one side's search words name the other thing.
    expect(differentKind(mk('wall clock', { keywords: ['wall clock', 'clock', 'watch'] }), mk('watch', { keywords: ['watch', 'wristwatch', 'leather watch'] }))).toBe(true);
    const together: [string, string][] = [['notebook', 'paper notebook'], ['bag', 'tool bag'], ['toolbox', 'tool bag'], ['CCTV camera', 'security camera'], ['wireless mouse', 'computer mouse'], ['monitor', 'TV screen'], ['phone screen', 'iPhone screen'], ['handbag', 'backpack']];
    for (const [a, b] of together) expect([a, b, compareKinds(mk(a), mk(b))]).toEqual([a, b, 'same']);
    // A report whose laptop was named "notebook" is still a laptop.
    expect(compareKinds(mk('notebook', { keywords: ['notebook', 'laptop', 'computer'] }), mk('laptop'))).toBe('same');
  });

  it('a name that is only a maker and a model is read from the search words', () => {
    const s23 = mk('Samsung S23', { brand: 'Samsung', keywords: ['smartphone', 'mobile phone', 'Samsung Galaxy'] });
    expect(compareKinds(s23, mk('phone'))).toBe('same');
    for (const other of ['tablet', 'laptop charger', 'handbag']) expect([other, differentKind(s23, mk(other))]).toEqual([other, true]);
  });

  it('a family booklet is a document, not a notebook', () => {
    expect(differentKind(mk('notebook', { keywords: ['notebook', 'booklet', 'lecture notes'] }), mk('family booklet', { keywords: ['family booklet', 'family book', 'document'] }))).toBe(true);
    expect(compareKinds(mk('family booklet'), mk('family book'))).toBe('same');
  });

  it('two things found together count as both', () => {
    for (const [both, one] of [['wallet with ID card', 'ID card'], ['wallet with ID card', 'wallet'], ['phone and charger', 'charger'], ['phone and charger', 'smartphone'], ['passport in wallet', 'passport'], ['money bag', 'cash'], ['money bag', 'bag'], ['phone wallet case', 'wallet'], ['smartphone with black case', 'phone']]) {
      expect([both, one, differentKind(mk(both), mk(one))]).toEqual([both, one, false]);
    }
  });

  it('the thing itself keeps its kind when other words stand around it', () => {
    for (const [a, b] of [['smartphone (Samsung Galaxy)', 'phone'], ['mobile wifi router', 'modem'], ['router mobile', 'modem'], ['car key remote', 'car keys'], ['handbag purse', 'handbag'], ['AirPods Pro case', 'AirPods'], ['glasses case', 'sunglasses'], ['USB modem', '4G modem'], ['HP laptop notebook', 'laptop']]) {
      expect([a, b, compareKinds(mk(a), mk(b))]).toEqual([a, b, 'same']);
    }
  });
});

describe('a difference in spelling does not cost points', () => {
  it('brand: what the AI read counts too', () => {
    expect(brandFactor(mk('watch', { brand: 'بودجر', aiBrand: 'Bugatti' }), mk('watch', { brand: 'Bugatti' }))).toBe(1);
    expect(brandFactor(mk('watch', { brand: 'كاسيو' }), mk('watch', { brand: 'Casio' }))).toBe(1); // a known brand in Arabic letters
    expect(brandFactor(mk('watch', { brand: 'Rolex' }), mk('watch', { brand: 'Casio' }))).toBe(0);
    expect(brandFactor(mk('watch', { brand: 'كاسيو' }), mk('watch', { brand: 'رولكس' }))).toBe(0);
  });
  it('brand: a product line is its maker', () => {
    for (const [line, maker] of [['iPhone', 'Apple'], ['iPhone 13 Pro', 'Apple'], ['MacBook', 'أبل'], ['Redmi', 'Xiaomi'], ['Redmi Note 12', 'شاومي'], ['POCO', 'Xiaomi'], ['Galaxy', 'Samsung'], ['جالكسي A54', 'سامسونج']])
      expect([line, maker, brandFactor(mk('phone', { brand: line }), mk('phone', { brand: maker }))]).toEqual([line, maker, 1]);
    for (const [a, b] of [['iPhone', 'Samsung'], ['Redmi', 'Samsung'], ['Galaxy', 'Apple'], ['Redmi', 'iPhone']])
      expect([a, b, brandFactor(mk('phone', { brand: a }), mk('phone', { brand: b }))]).toEqual([a, b, 0]);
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
  it('the contract of a car and the contract of a house are two; a plain contract goes with both', () => {
    for (const house of ['property sale contract', 'house rental contract', 'property deed', 'land ownership document'])
      for (const car of ['car sale contract', 'vehicle ownership document']) expect([car, house, differentKind(mk(car), mk(house))]).toEqual([car, house, true]);
    for (const c of ['car sale contract', 'property sale contract']) expect([c, differentKind(mk('sale contract'), mk(c))]).toEqual([c, false]);
    expect(differentKind(mk('property deed', { category: 'documents' }), mk('property sale contract', { category: 'documents' }))).toBe(false);
    expect(differentKind(mk('hearing aid'), mk('stethoscope'))).toBe(true);
  });
  it('a wallet and a handbag are not one kind (the real-test pair that scored 72)', () => {
    expect(differentKind(mk('wallet'), mk('handbag'))).toBe(true);
    expect(differentKind(mk('purse'), mk('wallet'))).toBe(false);
  });
});
