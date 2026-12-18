import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase.js', async () => (await import('./helpers/fakeDb.js')).supabaseMock);
vi.mock('../src/config.js', () => ({ env: () => ({ MATCH_MAX_KM: 25, MATCH_DAYS_BEFORE: 3, MATCH_DAYS_AFTER: 45 }) }));
vi.mock('../src/middleware/auth.js', () => {
  const signedIn = (req: any, _res: any, next: any) => {
    const id = String(req.headers['x-user']);
    req.user = { id, role: id === 'boss' ? 'admin' : 'user', staff: id === 'boss' ? { level: 'manager', username: 'boss', mustChange: false } : null };
    next();
  };
  const pass = (_req: any, _res: any, next: any) => next();
  return { requireAuth: signedIn, requireAdmin: pass, requireManager: pass, requireNotBlocked: pass };
});
vi.mock('../src/services/notify.js', () => ({ notify: async () => {} }));
vi.mock('../src/services/duplicates.js', () => ({ findDuplicates: async () => 0, similarOwnReports: async () => [], tellPossibleDuplicatesAfterHandover: async () => {} }));

const { tables } = await import('./helpers/fakeDb.js');
const { reportsRouter } = await import('../src/routes/reports.js');
const { adminRouter } = await import('../src/routes/admin.js');
const { findMatches } = await import('../src/matching/engine.js');
const { HttpError } = await import('../src/lib/errors.js');

const app = express();
app.use(express.json(), reportsRouter, adminRouter);
app.use((err: any, _req: any, res: any, _next: any) => void res.status(err instanceof HttpError ? err.status : 500).json({ error: err.message }));
const server = app.listen(0);
afterAll(() => void server.close());
const call = async (method: string, path: string, user: string) => {
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { method, headers: { 'x-user': user } });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
};

const report = (id: string, type: string, user_id: string, o: any = {}) =>
  tables.reports.push({
    id, type, user_id, title: id, description: '', category: 'jewelry', color: 'black', brand: null, status: 'approved', ai_status: 'done', photos: [], event_date: '2026-12-15', created_at: '2026-12-15T10:00:00Z',
    ai_attributes: { item_type: 'watch', category: 'jewelry', colors: ['black'], brand: null, distinguishing_marks: [], keywords_en: [], keywords_ar: [] },
    ...o,
  });

beforeEach(() => {
  for (const t of Object.values(tables)) t.length = 0;
});

describe('"not mine" on a match', () => {
  beforeEach(() => {
    report('L', 'lost', 'owner');
    report('F', 'found', 'finder');
    tables.matches.push({ id: 'm', lost_report_id: 'L', found_report_id: 'F', score: 90, status: 'suggested' });
  });
  const seen = async (reportId: string, user: string) => (await call('GET', `/reports/${reportId}/matches`, user)).body.length;

  it('the finder presses it: the owner still sees that the item may have been found', async () => {
    expect((await call('POST', '/matches/m/dismiss', 'finder')).status).toBe(200);
    expect(await seen('F', 'finder')).toBe(0);
    expect(await seen('L', 'owner')).toBe(1);
  });
  it('the owner presses it: the finder still sees it', async () => {
    await call('POST', '/matches/m/dismiss', 'owner');
    expect(await seen('L', 'owner')).toBe(0);
    expect(await seen('F', 'finder')).toBe(1);
    expect(tables.matches[0].status).toBe('suggested');
  });
  it('both press it: the match is over', async () => {
    await call('POST', '/matches/m/dismiss', 'owner');
    await call('POST', '/matches/m/dismiss', 'finder');
    expect([await seen('L', 'owner'), await seen('F', 'finder')]).toEqual([0, 0]);
    expect(tables.matches[0].status).toBe('dismissed');
  });
  it('pressing twice alone does not end it for the other side', async () => {
    await call('POST', '/matches/m/dismiss', 'finder');
    await call('POST', '/matches/m/dismiss', 'finder');
    expect(await seen('L', 'owner')).toBe(1);
  });
  it('somebody else cannot', async () => {
    expect((await call('POST', '/matches/m/dismiss', 'stranger')).status).toBe(403);
    expect(await seen('L', 'owner')).toBe(1);
  });
  it('one side alone cannot confirm a match and change the other report', async () => {
    expect((await call('POST', '/matches/m/confirm', 'finder')).status).toBe(404);
    expect(tables.reports.map((r) => r.status)).toEqual(['approved', 'approved']);
  });
  it('comparing the reports again does not bring it back to the one who said no', async () => {
    await call('POST', '/matches/m/dismiss', 'finder');
    await findMatches('L');
    expect(tables.matches).toHaveLength(1);
    expect(await seen('F', 'finder')).toBe(0);
  });
  it('the answer survives a score that falls, and a suggestion nobody answered is removed', async () => {
    const fall = async () => {
      Object.assign(tables.reports[0], { brand: 'Rolex', ai_attributes: { ...tables.reports[0].ai_attributes, item_type: 'gizmo' } });
      Object.assign(tables.reports[1], { brand: 'Casio', color: 'red', ai_attributes: { ...tables.reports[1].ai_attributes, item_type: 'widget', colors: ['red'] } });
      await findMatches('L');
    };
    await call('POST', '/matches/m/dismiss', 'finder');
    await fall();
    expect(tables.matches).toHaveLength(1);
    tables.matches[0].found_dismissed = false;
    await fall();
    expect(tables.matches).toHaveLength(0);
  });
});

describe('the matches page of the dashboard', () => {
  it('leaves out suggestions with a report that is no longer open, and keeps the confirmed ones', async () => {
    report('L', 'lost', 'owner');
    report('F', 'found', 'finder');
    report('X', 'found', 'bad', { status: 'rejected' });
    report('C', 'found', 'other', { status: 'closed' });
    report('RL', 'lost', 'a', { status: 'returned' });
    report('RF', 'found', 'b', { status: 'returned' });
    tables.matches.push(
      { id: 'open', lost_report_id: 'L', found_report_id: 'F', status: 'suggested', created_at: '1' },
      { id: 'rejected', lost_report_id: 'L', found_report_id: 'X', status: 'suggested', created_at: '2' },
      { id: 'closed', lost_report_id: 'L', found_report_id: 'C', status: 'suggested', created_at: '3' },
      { id: 'done', lost_report_id: 'RL', found_report_id: 'RF', status: 'confirmed', created_at: '4' },
      { id: 'elsewhere', lost_report_id: 'L', found_report_id: 'RF', status: 'suggested', created_at: '5' },
    );
    expect((await call('GET', '/admin/matches', 'boss')).body.map((m: any) => m.id).sort()).toEqual(['done', 'open']);
  });
});

describe('long lists', () => {
  const pages = async (path: string, user: string, size: number) => {
    const ids: string[] = [];
    let total = 0;
    for (let offset = 0; ; offset += size) {
      const { body } = await call('GET', `${path}limit=${size}&offset=${offset}`, user);
      ids.push(...body.items.map((i: any) => i.id));
      total = body.total;
      if (body.items.length < size) return { ids, total };
    }
  };

  it('every open report can be reached, in the app and in the dashboard', async () => {
    for (let i = 0; i < 230; i++) report(`r${i}`, 'lost', 'someone', { status: i < 120 ? 'pending' : 'approved' });
    const appList = await pages('/reports?', 'me', 50);
    expect([new Set(appList.ids).size, appList.total]).toEqual([110, 110]);
    const queue = await pages('/admin/reports?status=pending&', 'boss', 50);
    expect([new Set(queue.ids).size, queue.total]).toEqual([120, 120]);
  });

  it('the review queue can start with the report that has waited longest', async () => {
    for (let i = 0; i < 120; i++) report(`r${i}`, 'lost', 'someone', { status: 'pending', created_at: new Date(Date.UTC(2026, 10, 1) + i * 36e5).toISOString() });
    const oldest = await pages('/admin/reports?status=pending&sort=oldest&', 'boss', 50);
    expect(oldest.ids).toEqual(Array.from({ length: 120 }, (_, i) => `r${i}`));
    expect((await pages('/admin/reports?status=pending&', 'boss', 50)).ids[0]).toBe('r119');
  });

  it('accounts come in pages with real numbers', async () => {
    for (let i = 0; i < 650; i++) tables.profiles.push({ id: `u${i}`, role: i < 5 ? 'admin' : 'user', is_blocked: i % 50 === 0, created_at: i < 605 ? '2026-11-01T00:00:00Z' : '2026-12-05T00:00:00Z' });
    for (let i = 0; i < 1200; i++) tables.reports.push({ id: `x${i}`, user_id: 'u605' });
    const { ids, total } = await pages('/admin/users?role=user&', 'boss', 50);
    expect([new Set(ids).size, total]).toEqual([645, 645]);
    const first = (await call('GET', '/admin/users?role=user&limit=50&offset=0', 'boss')).body.items[0];
    expect(first).toMatchObject({ id: 'u605', report_count: 1200 }); // the newest account
    expect((await call('GET', '/admin/users/counts?since=2026-12-01T00:00:00.000Z', 'boss')).body).toEqual({ user: { active: 633, blocked: 12 }, admin: { active: 4, blocked: 1 }, joined: 45 });
  });

  it('without an offset the answer is the plain list, as open dashboard pages expect it', async () => {
    tables.profiles.push({ id: 'u', role: 'user', is_blocked: false, created_at: '2026-12-01' });
    expect((await call('GET', '/admin/users', 'boss')).body).toHaveLength(1);
    expect((await call('GET', '/admin/users?q=%25', 'boss')).body).toEqual([]);
    expect((await call('GET', '/admin/users?q=%25&offset=0', 'boss')).body).toEqual({ items: [], total: 0 });
  });
});
