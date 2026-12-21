import { describe, expect, it } from 'vitest';
import { DUPLICATE_SCORE, duplicateScore, OWN_SIMILAR_SCORE, rankSimilar } from '../src/services/duplicates.js';
import type { MatchableReport } from '../src/matching/types.js';

const attrs = (item_type: string, colors: string[], brand: string | null, marks: string[] = []) =>
  ({ item_type, category: 'wallet', colors, brand, model: null, material: null, size: null, distinguishing_marks: marks, keywords_en: [], keywords_ar: [], summary_en: '', summary_ar: '', contains_sensitive_document: false, photo_matches_report: null }) as any;

const base: MatchableReport = {
  id: 'a',
  type: 'found',
  title: 'محفظة سوداء',
  description: '',
  category: 'wallet',
  color: 'black',
  brand: 'Gucci',
  event_date: '2026-12-01',
  lat: 32.8941,
  lng: 13.2091,
  ai_attributes: attrs('wallet', ['black'], 'Gucci', ['gold logo']),
};

describe('duplicate detection', () => {
  it('two finders of the same wallet, same place and day: very high', () => {
    const b = { ...base, id: 'b', lat: 32.895, lng: 13.21, ai_attributes: attrs('wallet', ['black'], 'Gucci', ['gold logo']) };
    expect(duplicateScore(base, b)!).toBeGreaterThanOrEqual(DUPLICATE_SCORE);
  });
  it('never pairs a lost report with a found one', () => {
    expect(duplicateScore(base, { ...base, id: 'b', type: 'lost' })).toBeNull();
  });
  it('ignores another category, another kind of item, far away or weeks apart', () => {
    expect(duplicateScore(base, { ...base, id: 'b', category: 'phone' })).toBeNull();
    expect(duplicateScore(base, { ...base, id: 'b', ai_attributes: attrs('car keys', ['black'], null) })).toBeNull();
    expect(duplicateScore(base, { ...base, id: 'b', lat: 32.83, lng: 13.01 })).toBeNull(); // Janzour, ~19 km
    expect(duplicateScore(base, { ...base, id: 'b', event_date: '2026-12-20' })).toBeNull();
  });
  it('a different colour and brand stays below the threshold', () => {
    const b = { ...base, id: 'b', color: 'red', brand: 'Zara', ai_attributes: attrs('wallet', ['red'], 'Zara') };
    expect(duplicateScore(base, b)!).toBeLessThan(DUPLICATE_SCORE);
  });
  it('the real case of two people losing the same 4G modem: brand on one side, the AI less precise on one side', () => {
    const modem = (id: string, item: string, brand: string | null, lng: number, day: string): MatchableReport => ({
      ...base,
      id,
      type: 'lost',
      title: 'Ltt 4G',
      category: 'electronics',
      color: 'black',
      brand,
      event_date: day,
      lat: 32.8705,
      lng,
      ai_attributes: { ...attrs(item, ['black'], brand), category: 'electronics' },
    });
    const sara = modem('sara', 'modem', null, 13.2071, '2026-12-21');
    // Before the AI knew LTT devices: 72%, which the old 85% threshold dropped.
    expect(duplicateScore(sara, modem('ali', 'electronics device', 'Huawei', 13.2079, '2026-12-20'))!).toBeGreaterThanOrEqual(DUPLICATE_SCORE);
    // Read as a modem on both sides, as the AI now does: well above.
    expect(duplicateScore(sara, modem('ali', '4G modem', 'Huawei', 13.2079, '2026-12-20'))!).toBeGreaterThanOrEqual(85);
  });
  it('two wallets of another colour and no brand stay below the threshold (the AI is not even asked)', () => {
    const b = { ...base, id: 'b', color: 'brown', brand: null, ai_attributes: attrs('wallet', ['brown'], null) };
    expect(duplicateScore({ ...base, brand: null, ai_attributes: attrs('wallet', ['black'], null) }, b)!).toBeLessThan(DUPLICATE_SCORE);
  });
  it("finds the person's own similar draft and leaves different items out", () => {
    const draft: MatchableReport = { ...base, id: '', ai_attributes: null, brand: null };
    const same = { ...base, id: 'mine-1' };
    const other = { ...base, id: 'mine-2', color: 'red', ai_attributes: attrs('wallet', ['red'], null) };
    const shoes = { ...base, id: 'mine-3', category: 'clothing' };
    expect(rankSimilar(draft, [other, same, shoes], OWN_SIMILAR_SCORE).map((x) => x.report.id)).toEqual(['mine-1']);
  });
});
