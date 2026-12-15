import { beforeEach, describe, expect, it, vi } from 'vitest';

// A tiny stand-in for the database: the tables as arrays, and the few query steps the code uses.
const tables: Record<string, any[]> = { reports: [], matches: [] };
const notified: string[] = [];
let calls = 0;
vi.mock('../src/lib/supabase.js', () => {
  const query = (name: string) => {
    const tests: ((r: any) => boolean)[] = [];
    let change: any, remove = false, insert: any, window: [number, number] = [0, Infinity];
    const run = () => {
      calls++;
      const t = tables[name === 'reports_public' ? 'reports' : name];
      if (insert) { const row = { id: `m${t.length}`, status: 'suggested', ...insert }; t.push(row); return [row]; }
      const rows = t.filter((r) => tests.every((f) => f(r)));
      if (change) rows.forEach((r) => Object.assign(r, change));
      if (remove) rows.forEach((r) => t.splice(t.indexOf(r), 1));
      return rows.slice(window[0], window[1] + 1);
    };
    const q: any = {
      select: () => q, order: () => q, limit: () => q,
      range: (a: number, b: number) => ((window = [a, b]), q),
      eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
      in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
      update: (v: any) => ((change = v), q), delete: () => ((remove = true), q), insert: (v: any) => ((insert = v), q),
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }), single: async () => ({ data: run()[0] ?? null, error: null }),
      then: (ok: any, no: any) => Promise.resolve({ data: run(), error: null }).then(ok, no),
    };
    return q;
  };
  return {
    db: () => ({
      from: query,
      rpc: async (_f: string, p: any) => {
        calls++;
        const src = tables.reports.find((r) => r.id === p.p_report_id);
        return { data: tables.reports.filter((r) => r.type !== src.type && r.user_id !== src.user_id && ['approved', 'matched'].includes(r.status)).slice(0, p.p_limit).map((r) => ({ id: r.id, distance_km: 0.2, day_gap: 0 })), error: null };
      },
    }),
    must: (r: any) => { if (r.error) throw new Error(r.error.message); return r.data; },
    downloadPhoto: async () => null, signPhotos: async () => [],
  };
});
vi.mock('../src/config.js', () => ({ env: () => ({ MATCH_MAX_KM: 25, MATCH_DAYS_BEFORE: 3, MATCH_DAYS_AFTER: 45 }) }));
vi.mock('../src/services/notify.js', () => ({ notify: async (id: string) => void notified.push(id) }));
vi.mock('../src/services/duplicates.js', () => ({ findDuplicates: async () => 0 }));

const { findMatches } = await import('../src/matching/engine.js');
const { sweepOpenReports } = await import('../src/matching/queue.js');

const report = (id: string, type: string, item: string, o: any = {}) =>
  tables.reports.push({ id, user_id: `u-${id}`, type, title: id, description: '', category: 'other', color: 'black', brand: null, event_date: '2026-12-15', status: 'approved', photos: [], ai_attributes: { item_type: item, category: 'other', colors: ['black'], brand: null, distinguishing_marks: [], keywords_en: [], keywords_ar: [] }, ...o });

beforeEach(() => { tables.reports.length = 0; tables.matches.length = 0; notified.length = 0; calls = 0; });

describe('findMatches', () => {
  it('finds the right report behind many nearer ones, without a query per report', async () => {
    for (let i = 0; i < 240; i++) report(`F${i}`, 'found', 'phone');
    report('F-watch', 'found', 'wristwatch', { category: 'electronics' });
    report('L', 'lost', 'watch', { category: 'jewelry' });
    expect(await findMatches('L')).toBe(1);
    expect(tables.matches).toMatchObject([{ lost_report_id: 'L', found_report_id: 'F-watch' }]);
    expect(calls).toBeLessThan(12);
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
