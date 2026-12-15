import { describe, expect, it } from 'vitest';
import { filterScore, haversineKm, normalizeColor, passesHardFilters, tokenize } from '../src/matching/filterScore.js';
import type { MatchableReport } from '../src/matching/types.js';

const base = (o: Partial<MatchableReport>): MatchableReport => ({
  id: 'x',
  type: 'lost',
  title: '',
  description: '',
  category: 'wallet',
  event_date: '2026-10-01',
  lat: 32.85,
  lng: 13.2,
  ...o,
});

describe('normalizeColor', () => {
  it('maps Arabic and English to the same colour', () => {
    expect(normalizeColor('أسود')).toBe('black');
    expect(normalizeColor('Black')).toBe('black');
    expect(normalizeColor('dark grey')).toBe('gray');
    expect(normalizeColor('رمادي')).toBe('gray');
  });
  it('keeps every key of the app colour list as is', () => {
    const keys = ['black', 'white', 'gray', 'silver', 'gold', 'red', 'blue', 'navy', 'green', 'brown', 'beige', 'yellow', 'orange', 'pink', 'purple', 'multicolor'];
    for (const k of keys) expect(normalizeColor(k)).toBe(k);
  });
  it('maps AI and Arabic wording of multicolour to the app key', () => {
    expect(normalizeColor('multicoloured')).toBe('multicolor');
    expect(normalizeColor('متعدد الألوان')).toBe('multicolor');
  });
});

describe('tokenize', () => {
  it('strips the Arabic article and stopwords', () => {
    const t = tokenize('لقيت المحفظة في الكافتيريا');
    expect(t.has('محفظة')).toBe(true);
    expect(t.has('في')).toBe(false);
  });
});

describe('haversineKm', () => {
  it('Tripoli to Benghazi is roughly 650 km', () => {
    expect(haversineKm(32.8872, 13.1913, 32.1167, 20.0667)).toBeGreaterThan(600);
    expect(haversineKm(32.8872, 13.1913, 32.1167, 20.0667)).toBeLessThan(700);
  });
});

describe('passesHardFilters', () => {
  const lost = base({ id: 'L', type: 'lost' });
  it('rejects same type, other category, too far, and too late', () => {
    expect(passesHardFilters(lost, base({ id: 'F', type: 'lost' }))).toBeNull();
    expect(passesHardFilters(lost, base({ id: 'F', type: 'found', category: 'phone' }))).toBeNull();
    expect(passesHardFilters(lost, base({ id: 'F', type: 'found', lat: 32.1, lng: 20.0 }))).toBeNull();
    expect(passesHardFilters(lost, base({ id: 'F', type: 'found', event_date: '2027-01-01' }))).toBeNull();
  });
  it('accepts a nearby found item a day later', () => {
    const c = passesHardFilters(lost, base({ id: 'F', type: 'found', event_date: '2026-10-02', lat: 32.851 }));
    expect(c).not.toBeNull();
    expect(c!.dayGap).toBe(1);
  });
  it('treats "other" as compatible with any category', () => {
    expect(passesHardFilters(lost, base({ id: 'F', type: 'found', category: 'other' }))).not.toBeNull();
  });
  it('keeps one item filed under two categories', () => {
    const ai = (category: string, item_type: string) => ({ category, item_type, colors: [] }) as never;
    const watch = base({ id: 'L', type: 'lost', category: 'jewelry', ai_attributes: ai('jewelry', 'watch') });
    // The AI read the same category, or both are watches.
    expect(passesHardFilters(watch, base({ id: 'F', type: 'found', category: 'electronics', ai_attributes: ai('jewelry', 'wristwatch') }))).not.toBeNull();
    expect(passesHardFilters(watch, base({ id: 'F', type: 'found', category: 'electronics', ai_attributes: ai('electronics', 'wristwatch') }))).not.toBeNull();
    expect(passesHardFilters(watch, base({ id: 'F', type: 'found', category: 'electronics', ai_attributes: ai('electronics', 'TV remote') }))).toBeNull();
  });
});

describe('filterScore', () => {
  const lost = base({ id: 'L', title: 'Black leather wallet', description: 'lost in cafeteria', color: 'black' });
  it('scores the same colour higher than a conflicting colour', () => {
    const same = base({ id: 'A', type: 'found', title: 'محفظة سوداء جلد', description: 'leather wallet cafeteria', color: 'اسود' });
    const diff = base({ id: 'B', type: 'found', title: 'Red wallet', description: 'cafeteria', color: 'red' });
    const s1 = filterScore(lost, { report: same, distanceKm: 0.2, dayGap: 0 }).total;
    const s2 = filterScore(lost, { report: diff, distanceKm: 0.2, dayGap: 0 }).total;
    expect(s1).toBeGreaterThan(s2);
  });
  it('stays within 0..100', () => {
    const s = filterScore(lost, { report: lost, distanceKm: 0, dayGap: 0 }).total;
    expect(s).toBeGreaterThanOrEqual(0);
    expect(s).toBeLessThanOrEqual(100);
  });
});
