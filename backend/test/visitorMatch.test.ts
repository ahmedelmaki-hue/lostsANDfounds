import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase.js', async () => (await import('./helpers/fakeDb.js')).supabaseMock);
vi.mock('@supabase/supabase-js', async () => ({ createClient: (await import('./helpers/fakeDb.js')).signInClient }));
vi.mock('../src/config.js', () => ({ env: () => ({ SUPABASE_URL: 'http://x', SUPABASE_SERVICE_ROLE_KEY: 'k', AUTO_APPROVE_REPORTS: false, MATCH_MAX_KM: 25 }) }));
vi.mock('../src/matching/queue.js', () => ({ enqueueAnalysis: () => {}, enqueueMatching: () => {} }));
vi.mock('../src/services/notify.js', () => ({ notify: async () => {} }));

const { accounts, tables, tokenOf } = await import('./helpers/fakeDb.js');
const { reportsRouter } = await import('../src/routes/reports.js');
const { HttpError } = await import('../src/lib/errors.js');

const app = express();
app.use(express.json(), reportsRouter);
app.use((err: any, _req: any, res: any, _next: any) => void res.status(err instanceof HttpError ? err.status : 500).json({ error: err.message }));
const server = app.listen(0);
afterAll(() => void server.close());
const page = async (id: string, as: string) => {
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/reports/${id}`, { headers: { authorization: `Bearer ${tokenOf(as)}` } });
  return (await res.json()) as any;
};

const person = (id: string) => {
  accounts.push({ id, email: '', password: '', phone_confirmed_at: '2026-01-01' });
  tables.profiles.push({ id, display_name: id, role: 'user', is_blocked: false });
};
const report = (id: string, user_id: string, type: string, status = 'approved') =>
  tables.reports.push({ id, user_id, type, status, title: `عنوان ${id}`, description: '', category: 'wallet', photos: [], ai_status: 'done', event_date: '2026-12-15', created_at: '2026-12-15', lat: 32.89, lng: 13.19 });
/** A stored match: all factors full except the colour, which gives the score. */
const match = (id: string, lost: string, found: string, colour: number, o: Record<string, unknown> = {}) =>
  tables.matches.push({
    id,
    lost_report_id: lost,
    found_report_id: found,
    status: 'suggested',
    day_gap: 1,
    score: 0,
    ai_score: null,
    lost_dismissed: false,
    found_dismissed: false,
    reasons: JSON.stringify({ v: 2, factors: { category: 1, colour, brand: 1, distance: 1, time: 1, marks: 1 } }),
    ...o,
  });

beforeEach(() => {
  for (const t of Object.values(tables)) t.length = 0;
  accounts.length = 0;
  for (const p of ['ann', 'ben', 'cat']) person(p);
  report('L', 'ann', 'lost'); // someone else's lost report, seen by ben who found something
  report('F1', 'ben', 'found');
  report('F2', 'ben', 'found');
});

describe("someone else's report shows the visitor's own match", () => {
  it("the best of the visitor's reports, with its score and reasons", async () => {
    match('m1', 'L', 'F1', 0); // 80
    match('m2', 'L', 'F2', 1); // 100
    const r = await page('L', 'ben');
    expect(r.my_match).toMatchObject({ id: 'm2', score: 100, my_report: { id: 'F2', title: 'عنوان F2', type: 'found' }, day_gap: 1 });
    expect(JSON.parse(r.my_match.reasons).factors).toMatchObject({ category: 1, colour: 1 });
  });

  it('not to the owner of the report, nor to someone without a matching report', async () => {
    match('m1', 'L', 'F1', 1);
    expect((await page('L', 'ann')).my_match).toBeUndefined();
    expect((await page('L', 'cat')).my_match).toBeNull();
  });

  it('not when the visitor said "not mine", nor below 50%, nor for a closed report of theirs', async () => {
    match('m1', 'L', 'F1', 1, { found_dismissed: true });
    expect((await page('L', 'ben')).my_match).toBeNull();
    tables.matches.length = 0;
    match('m1', 'L', 'F1', 0, { reasons: JSON.stringify({ v: 2, factors: { category: 0, colour: 0, brand: 0.5, distance: 1, time: 1, marks: 0.5 } }) });
    expect((await page('L', 'ben')).my_match).toBeNull();
    tables.matches.length = 0;
    match('m1', 'L', 'F1', 1);
    tables.reports.find((r) => r.id === 'F1').status = 'closed';
    expect((await page('L', 'ben')).my_match).toBeNull();
  });

  it("a match the other side dismissed still shows: only the visitor's own answer hides it", async () => {
    match('m1', 'L', 'F1', 1, { lost_dismissed: true });
    expect((await page('L', 'ben')).my_match).toMatchObject({ id: 'm1' });
  });
});
