import { describe, expect, it } from 'vitest';
import { closeness, compareDetails } from '../src/matching/itemDetails.js';
import { publicMatch } from '../src/matching/publicMatch.js';
import type { MatchableReport } from '../src/matching/types.js';
import { NOTIFY_THRESHOLD, reasonsJson, SHOW_THRESHOLD, weightedScore } from '../src/matching/weightedScore.js';

const mk = (title: string, item: string, description = '') =>
  ({ id: 'x', type: 'lost', title, description, category: 'other', color: 'black', brand: null, event_date: '2026-12-20', ai_attributes: { item_type: item, category: 'other', colors: ['black'], brand: null, model: null, keywords_en: [], keywords_ar: [], distinguishing_marks: [] } }) as unknown as MatchableReport;
const near = { distanceKm: 0.2, dayGap: 0 };
const opts = { radiusKm: 25, maxDays: 45 };

describe('details that tell two things of one kind apart', () => {
  it.each([
    ['محفظة رجالية سودا', 'محفظة نسائية سودا', 'wallet'],
    ["men's wallet", 'دزدان نسائي', 'wallet'],
    ['خاتم ذهب رجالي', 'خاتم ذهب نسائي بحجر الماس', 'ring'],
    ['ساعة مش نسائية', 'ساعة نسائية', 'watch'],
    ['شنطة متاع مدرسة', 'شنطة يد', 'bag'],
    ['دزدان قهوي متاع راجل', 'دزدان نسواني قهوي', 'wallet'],
    ['محفظة متاعة بنت', 'محفظة متاع الراجل', 'wallet'],
    ['نضارة النظر متاعي', 'نضارة شمس ريبان', 'glasses'],
    ['نضارة مش شمسية', 'نظارات شمسية', 'glasses'],
    ['كندرة سودا', 'حذاء رياضي أسود', 'shoes'],
    ['حذاء رسمي', 'سبيدرو اسود', 'shoes'],
    ['خاتم خطوبة ألماس', 'محبس فضة بفص اسود', 'ring'],
  ])('%s / %s differ', (a, b, item) => {
    expect(compareDetails(mk(a, item), mk(b, item)).differ).toBeGreaterThan(0);
    const w = weightedScore(mk(a, item), mk(b, item), near, opts);
    expect(w.score).toBeLessThan(NOTIFY_THRESHOLD);
    expect(w.score).toBeGreaterThanOrEqual(SHOW_THRESHOLD);
    // The score the owner sees is worked out again from what is stored.
    expect(publicMatch({ score: w.score, ai_score: null, day_gap: 0, reasons: reasonsJson(w, near) }, {}, {}, 25).score).toBeLessThan(NOTIFY_THRESHOLD);
  });

  it.each([
    ['محفظة رجالية', 'محفظة سودا', 'wallet'],
    ['محفظة رجالية', "men's wallet", 'wallet'],
    ['شنطة مدرسة', 'شنطة لابتوب', 'bag'],
    ['شنطة ظهر', 'شنطة سودا', 'bag'],
    ['خاتم الماس', 'خاتم بفص ابيض', 'ring'],
    ['خاتم الماس', 'خاتم ذهب', 'ring'],
    ['نضارة نظر عدساتها تتبدل في الشمس', 'نظارة طبية', 'glasses'],
    ['نضارة سودا', 'نضارة شمس', 'glasses'],
    ['محفظة طبية', 'محفظة شمسية', 'wallet'],
    ['كندرة سودا', 'حذاء رسمي أسود', 'formal shoes'],
    ['كندرة سودا', 'حذاء أسود', 'shoes'],
    ['سبيدرو نايك', 'حذاء رياضي', 'sneakers'],
    ['محفظة رجالية ونسائية', 'محفظة نسائية', 'wallet'],
  ])('%s / %s may be one', (a, b, item) => expect(compareDetails(mk(a, item), mk(b, item)).differ).toBe(0));

  it('a differing detail never hides a pair that was shown', () => {
    const far = { distanceKm: 25, dayGap: 45 };
    const plain = weightedScore(mk('محفظة', 'wallet'), mk('محفظة', 'wallet'), far, opts).score;
    expect(plain).toBeGreaterThanOrEqual(SHOW_THRESHOLD);
    expect(weightedScore(mk('محفظة رجالية', 'wallet'), mk('محفظة نسائية', 'wallet'), far, opts).score).toBeGreaterThanOrEqual(SHOW_THRESHOLD);
  });

  it('a search puts the closest first and never uses the hidden description', () => {
    const wanted = mk('شنطة مش متاع نسوان، متاع مدرسة سودا', 'school bag');
    const [back, plain] = [mk('شنطة ظهر سودا', 'backpack'), mk('شنطة سودا فيها لابتوب', 'bag')];
    expect(closeness(wanted, back)).toBeGreaterThan(closeness(wanted, plain));
    const hidden = mk('محفظة', 'wallet', 'محفظة نسائية');
    const search = (t: string) => weightedScore(mk(t, 'wallet'), hidden, { distanceKm: null, dayGap: null }, { ...opts, skip: ['marks'] });
    expect(search('محفظة رجالية')).toEqual(search('محفظة نسائية'));
    expect(closeness(mk('محفظة رجالية', 'wallet'), hidden)).toBe(closeness(mk('محفظة نسائية', 'wallet'), hidden));
  });
});
