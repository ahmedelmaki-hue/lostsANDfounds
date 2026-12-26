import { describe, expect, it } from 'vitest';
import { askWhatItIs, publicCandidate, saysWhatItIs } from '../src/ai/smartSearch.js';
import type { MatchableReport } from '../src/matching/types.js';

const found = {
  id: 'r1',
  type: 'found',
  title: 'محفظة جلد سوداء',
  description: 'فيها 200 دينار وبطاقة باسم أحمد',
  category: 'wallet',
  color: 'black',
  brand: 'Fossil',
  event_date: '2026-12-01',
  city: 'Tripoli',
  ai_attributes: {
    item_type: 'wallet',
    colors: ['black'],
    brand: 'Fossil',
    model: 'ML3992',
    distinguishing_marks: ['scratch on the corner', 'initials A.M.'],
    keywords_en: ['wallet', 'leather'],
    keywords_ar: ['محفظة', 'جلد'],
  },
} as unknown as MatchableReport;

const read = (item_type: string | null, category: string | null = null, brand: string | null = null) => ({ item_type, category, colors: ['black'], brand });

describe('a description that does not say what the item is', () => {
  it.each([[null, null, null], ['', 'other', null], ['item', 'other', null], ['black thing', null, null], ['small white item', null, null], ['Apple device', null, null], ['fossil item', null, 'Fossil']])(
    'asks for %s / %s / %s',
    (item, category, brand) => expect(saysWhatItIs(read(item, category, brand))).toBe(false),
  );
  it.each([['wallet', null], ['iPhone', null], ['iPhone charger', 'other'], ['umbrella', 'other'], ['hair dryer', 'other'], ['USB device', null], [null, 'jewelry'], ['item', 'phone']])('searches for %s / %s', (item, category) =>
    expect(saysWhatItIs(read(item, category, 'Apple'))).toBe(true),
  );
  it('searches when the person chose a category', () => {
    expect(saysWhatItIs(read(null), 'wallet')).toBe(true);
    expect(saysWhatItIs(read(null), 'other')).toBe(false);
  });
  it('asks in the language of the person', () => {
    expect(askWhatItIs('ar').question).toContain('ما هو الغرض؟');
    expect(askWhatItIs('en').question).toContain('What is the item?');
  });
});

describe('smart search sends the AI public attributes only', () => {
  it('keeps what any user already sees', () => {
    const c = publicCandidate(found);
    expect(c.title).toBe('محفظة جلد سوداء');
    expect(c.category).toBe('wallet');
    expect(c.color).toBe('black');
    expect(c.attributes?.item_type).toBe('wallet');
    expect(c.attributes?.keywords_ar).toContain('محفظة');
  });

  it('never includes the description, model or distinguishing marks (ownership proof)', () => {
    const sent = JSON.stringify(publicCandidate(found));
    expect(sent).not.toContain('200 دينار');
    expect(sent).not.toContain('ML3992');
    expect(sent).not.toContain('scratch');
    expect(sent).not.toContain('A.M.');
  });
});
