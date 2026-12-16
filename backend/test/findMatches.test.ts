import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase.js', async () => (await import('./helpers/fakeDb.js')).supabaseMock);
vi.mock('../src/config.js', () => ({ env: () => ({ MATCH_MAX_KM: 25, MATCH_DAYS_BEFORE: 3, MATCH_DAYS_AFTER: 45 }) }));
vi.mock('../src/services/notify.js', () => ({ notify: async (id: string) => void notified.push(id) }));
vi.mock('../src/services/duplicates.js', () => ({ findDuplicates: async () => 0 }));

const { calls, tables } = await import('./helpers/fakeDb.js');
const notified: string[] = [];
const { findMatches } = await import('../src/matching/engine.js');
const { sweepOpenReports } = await import('../src/matching/queue.js');

const report = (id: string, type: string, item: string, o: any = {}) =>
  tables.reports.push({ id, user_id: `u-${id}`, type, title: id, description: '', category: 'other', color: 'black', brand: null, event_date: '2026-12-15', status: 'approved', photos: [], ai_attributes: { item_type: item, category: 'other', colors: ['black'], brand: null, distinguishing_marks: [], keywords_en: [], keywords_ar: [] }, ...o });

beforeEach(() => { tables.reports.length = 0; tables.matches.length = 0; notified.length = 0; calls.n = 0; });

describe('findMatches', () => {
  it('finds the right report behind many nearer ones, without a query per report', async () => {
    for (let i = 0; i < 240; i++) report(`F${i}`, 'found', 'phone');
    report('F-watch', 'found', 'wristwatch', { category: 'electronics' });
    report('L', 'lost', 'watch', { category: 'jewelry' });
    expect(await findMatches('L')).toBe(1);
    expect(tables.matches).toMatchObject([{ lost_report_id: 'L', found_report_id: 'F-watch' }]);
    expect(calls.n).toBeLessThan(12);
  });

  it('a pending report is not matched', async () => {
    report('F', 'found', 'watch', { status: 'pending' });
    report('L', 'lost', 'watch');
    expect(await findMatches('L')).toBe(0);
  });

  it('the sweep finds a missed match once, notifies once, and never revives a dismissed one', async () => {
    report('F', 'found', 'wristwatch');
    report('F2', 'found', 'watch');
    report('L', 'lost', 'watch');
    tables.matches.push({ id: 'old', lost_report_id: 'L', found_report_id: 'F2', status: 'dismissed', score: 90 });
    await sweepOpenReports();
    await vi.waitFor(() => expect(tables.matches).toHaveLength(2));
    await vi.waitFor(() => expect(notified.sort()).toEqual(['u-F', 'u-L']));
    await sweepOpenReports();
    await new Promise((r) => setTimeout(r, 50));
    expect(tables.matches).toHaveLength(2);
    expect(notified).toHaveLength(2);
    expect(tables.matches[0].status).toBe('dismissed');
  });
});
