import { describe, expect, it } from 'vitest';
import { otherModel } from '../src/matching/itemModel.js';
import { publicMatch } from '../src/matching/publicMatch.js';
import type { MatchableReport } from '../src/matching/types.js';
import { NOTIFY_THRESHOLD, reasonsJson, SHOW_THRESHOLD, weightedScore } from '../src/matching/weightedScore.js';

const mk = (title: string, model: string | null = null, brand = 'Apple') =>
  ({ id: 'x', type: 'lost', title, description: '', category: 'phone', color: 'blue', brand, event_date: '2026-12-20', ai_attributes: { item_type: 'phone', category: 'phone', colors: ['blue'], brand, model, keywords_en: [], keywords_ar: [], distinguishing_marks: [] } }) as unknown as MatchableReport;
const near = { distanceKm: 0.2, dayGap: 0 };
const opts = { radiusKm: 25, maxDays: 45 };

describe('two models are not one item', () => {
  it.each([['iPhone 13', 'iPhone 7'], ['13', 'iPhone 11'], ['S23', 'A12'], ['Galaxy S23 Ultra', 'Galaxy A23'], ['XR', '13'], ['iPhone 13 128GB', 'iPhone 11 128GB'], ['S23 5G', 'A54 5G'], ['Series 7', 'Series 8'], ['iPhone7', 'iPhone 17']])('%s / %s', (a, b) =>
    expect(otherModel(mk('هاتف', a), mk('هاتف', b))).toBe(true),
  );
  it.each([['iPhone 13', '13 Pro Max'], ['iPhone 13', null], ['Galaxy S23', 'S23 5G'], ['S 23', 'S23'], ['Note 12', '12'], ['SM-A125F', 'A12'], ['128GB', '13'], ['Corolla', '2015']])('%s / %s may be one', (a, b) =>
    expect(otherModel(mk('هاتف', a), mk('هاتف', b))).toBe(false),
  );
  it.each([['ايفون 13 ازرق', 'آيفون 7 ازرق', true], ['iphone 13', 'ايفون ١٣', false], ['سامسونج S23', 'جالكسي A12', true], ['ريدمي نوت 12', 'Redmi Note 10', true], ['سامسونق اس 22 اخضر', 'نقال سامسونج S21', true], ['سامسونق إس ٢٢', 'جالكسي S22 Ultra', false], ['سامسونج ايه 54', 'Samsung A34', true], ['لقيت 3 نقالات واساسي 22', 'سامسونج S21', false], ['ايفون ازرق', 'ايفون 7', false], ['3 مفاتيح', 'ايفون 7', false], ['ايفون 128 جيجا', 'ايفون 13', false]])('titles: %s / %s → %s', (a, b, want) =>
    expect(otherModel(mk(a), mk(b), true)).toBe(want),
  );

  it('the pair is shown but nobody is notified, also after the public score is worked out again', () => {
    const [a, b] = [mk('ايفون 13'), mk('ايفون 7')];
    const w = weightedScore(a, b, near, opts);
    expect(w.score).toBeLessThan(NOTIFY_THRESHOLD);
    expect(w.score).toBeGreaterThanOrEqual(SHOW_THRESHOLD);
    const seen = publicMatch({ score: w.score, ai_score: null, day_gap: 0, reasons: reasonsJson(w, near) }, {}, {}, 25);
    expect(seen.score).toBeLessThan(NOTIFY_THRESHOLD);
    expect(seen.reasons).not.toContain('model');
    expect(weightedScore(mk('ايفون 13'), mk('ايفون 13'), near, opts).score).toBeGreaterThanOrEqual(NOTIFY_THRESHOLD);
  });

  it('a search never tells the hidden model of a found item', () => {
    const search = (text: string) => weightedScore(mk(text), mk('هاتف ازرق', 'iPhone 7'), { distanceKm: null, dayGap: null }, { ...opts, skip: ['marks'] });
    expect(search('ايفون 13')).toEqual(search('ايفون 7'));
  });
});
