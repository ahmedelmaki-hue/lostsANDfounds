import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase.js', async () => (await import('./helpers/fakeDb.js')).supabaseMock);
vi.mock('@supabase/supabase-js', async () => ({ createClient: (await import('./helpers/fakeDb.js')).signInClient }));
vi.mock('../src/config.js', () => ({ env: () => ({ SUPABASE_URL: 'http://x', SUPABASE_SERVICE_ROLE_KEY: 'k', AUTO_APPROVE_REPORTS: false }) }));
vi.mock('../src/matching/queue.js', () => ({ enqueueAnalysis: () => {}, enqueueMatching: () => {} }));
vi.mock('../src/services/notify.js', () => ({ notify: async () => {} }));
vi.mock('express-rate-limit', () => ({ default: () => (_req: any, _res: any, next: any) => next() }));

// The real sign-in checks and routes, with a stand-in database.
const { accounts, broken, tables, tokenOf } = await import('./helpers/fakeDb.js');
const { adminRouter } = await import('../src/routes/admin.js');
const { reportsRouter } = await import('../src/routes/reports.js');
const { staffRouter } = await import('../src/routes/staff.js');
const { HttpError } = await import('../src/lib/errors.js');

const app = express();
app.use(express.json(), staffRouter, reportsRouter, adminRouter);
app.use((err: any, _req: any, res: any, _next: any) => void res.status(err instanceof HttpError ? err.status : 500).json({ error: err.message }));
const server = app.listen(0);
afterAll(() => void server.close());
const call = async (method: string, path: string, as: string, body?: unknown) => {
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenOf(as)}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
};

const BOSS = '00000000-0000-4000-8000-000000000001';
const MOD = '00000000-0000-4000-8000-000000000002';
const person = (id: string, name: string, o: any = {}) => {
  accounts.push({ id, email: '', password: '', phone_confirmed_at: '2026-01-01' });
  tables.profiles.push({ id, display_name: name, role: 'user', is_blocked: false, ...o });
};
const report = (id: string, status: string, o: any = {}) =>
  tables.reports.push({ id, user_id: 'ann', type: 'found', status, title: `عنوان ${id}`, description: '', color: null, brand: null, photos: [], ai_status: 'done', event_date: '2026-12-15', created_at: '2026-12-15', ...o });
const log = () => tables.staff_log.map(({ staff_name, staff_level, action, subject, details }) => ({ staff_name, staff_level, action, subject, details }));

beforeEach(() => {
  for (const t of Object.values(tables)) t.length = 0;
  for (const k of Object.keys(broken)) delete broken[k];
  accounts.length = 0;
  person(BOSS, 'المدير', { role: 'admin' });
  person(MOD, 'مشرف', { role: 'admin' });
  tables.staff_accounts.push({ id: BOSS, username: 'boss', level: 'manager', must_change_password: false }, { id: MOD, username: 'mod', level: 'moderator', must_change_password: false });
  person('ann', 'سارة');
});

describe('the staff log', () => {
  it('says who approved and who rejected a report, and why', async () => {
    report('A', 'pending');
    report('B', 'pending');
    expect((await call('POST', '/admin/reports/A/review', MOD, { decision: 'approve' })).status).toBe(200);
    expect((await call('POST', '/admin/reports/B/review', BOSS, { decision: 'reject', reason: 'بلاغ مزيف' })).status).toBe(200);
    expect(log()).toEqual([
      { staff_name: 'مشرف', staff_level: 'moderator', action: 'report_approved', subject: 'عنوان A', details: null },
      { staff_name: 'المدير', staff_level: 'manager', action: 'report_rejected', subject: 'عنوان B', details: 'بلاغ مزيف' },
    ]);
  });

  it('keeps the title of a deleted report; an owner deleting their own is not staff work', async () => {
    report('A', 'approved');
    report('B', 'approved');
    expect((await call('DELETE', '/reports/A', BOSS)).status).toBe(204);
    expect((await call('DELETE', '/reports/B', 'ann')).status).toBe(204);
    expect(log()).toMatchObject([{ action: 'report_deleted', subject: 'عنوان A', staff_name: 'المدير' }]);
  });

  it('records photos, flags, duplicates and matching again', async () => {
    report('A', 'approved', { photos: ['ann/1.jpg', 'ann/2.jpg'] });
    report('B', 'approved');
    tables.flags.push({ id: 'f1', report_id: 'A', reporter_id: 'x', reason: 'مشبوه', status: 'open' }, { id: 'f2', report_id: 'B', reporter_id: 'x', reason: 'مزيف', status: 'open' });
    (tables.duplicate_candidates ??= []).push({ id: 'd1', report_id: 'B', other_report_id: 'A', status: 'open' });
    await call('POST', '/admin/reports/A/photos/remove', MOD, { path: 'ann/1.jpg' });
    await call('POST', '/admin/reports/A/photos/ok', MOD);
    await call('POST', '/admin/reports/A/rematch', MOD);
    await call('POST', '/admin/flags/f1', MOD, { action: 'dismiss' });
    await call('POST', '/admin/duplicates/d1', MOD, { action: 'dismiss' });
    await call('POST', '/admin/flags/f2', MOD, { action: 'remove_report' });
    expect(tables.staff_log.map((r) => r.action)).toEqual(['photo_removed', 'photos_ok', 'report_rematched', 'flag_dismissed', 'duplicate_dismissed', 'flag_report_removed']);
    expect(tables.staff_log[5]).toMatchObject({ report_id: 'B', subject: 'عنوان B', details: 'مزيف' });
  });

  it('records blocking, unblocking and the staff accounts, never a password', async () => {
    await call('PATCH', '/admin/users/ann', BOSS, { is_blocked: true });
    await call('PATCH', '/admin/users/ann', BOSS, { is_blocked: false });
    const added = await call('POST', '/admin/staff', BOSS, { username: 'new.mod', display_name: 'مشرف جديد' });
    const reset = await call('POST', `/admin/staff/${added.body.id}/password`, BOSS);
    await call('DELETE', `/admin/staff/${added.body.id}`, BOSS);
    expect(log().map((r) => [r.action, r.subject])).toEqual([
      ['account_blocked', 'سارة'],
      ['account_unblocked', 'سارة'],
      ['staff_added', 'مشرف جديد'],
      ['staff_password_reset', 'new.mod'],
      ['staff_removed', 'new.mod'],
    ]);
    const all = JSON.stringify(tables.staff_log);
    expect(all).not.toContain(added.body.password);
    expect(all).not.toContain(reset.body.password);
  });

  it('a refused action is not recorded', async () => {
    report('A', 'returned');
    expect((await call('POST', '/admin/reports/A/review', MOD, { decision: 'approve' })).status).toBe(409);
    expect((await call('PATCH', '/admin/users/ann', MOD, { is_blocked: true })).status).toBe(403);
    expect(tables.staff_log).toHaveLength(0);
  });
});

describe('the report page says who approved it', () => {
  const approver = async () => (await call('GET', '/admin/reports/A', MOD)).body.approved_by;
  it('the last one who approved it, for every staff member; not while it waits or is rejected', async () => {
    report('A', 'pending');
    expect(await approver()).toBeNull();
    await call('POST', '/admin/reports/A/review', BOSS, { decision: 'approve' });
    expect(await approver()).toBe('المدير');
    await call('POST', '/admin/reports/A/review', BOSS, { decision: 'reject', reason: 'بلاغ مزيف' });
    expect(await approver()).toBeNull();
    tables.staff_log.forEach((r) => (r.created_at = '2026-12-01T00:00:00Z'));
    await call('POST', '/admin/reports/A/review', MOD, { decision: 'approve' });
    expect(await approver()).toBe('مشرف');
  });
  it('nobody for a report approved before the log; and a broken log does not close the page', async () => {
    report('A', 'approved');
    expect(await approver()).toBeNull();
    broken.staff_log = { code: '57014', message: 'timeout' };
    expect((await call('GET', '/admin/reports/A', MOD)).status).toBe(200);
  });
});

describe('reading the log', () => {
  const row = (id: string, staff_id: string, action: string, created_at: string) => tables.staff_log.push({ id, staff_id, action, created_at });
  beforeEach(() => {
    row('1', MOD, 'report_approved', '2026-12-20T10:00:00Z');
    row('2', BOSS, 'account_blocked', '2026-12-21T10:00:00Z');
    row('3', MOD, 'report_rejected', '2026-12-22T10:00:00Z');
  });

  it('newest first, page by page, by kind and by person', async () => {
    const ids = async (q: string) => (await call('GET', `/admin/activity?${q}`, BOSS)).body.items.map((r: any) => r.id);
    expect(await ids('')).toEqual(['3', '2', '1']);
    expect(await ids('limit=1&offset=1')).toEqual(['2']);
    expect(await ids('group=reports')).toEqual(['3', '1']);
    expect(await ids(`staff=${BOSS}`)).toEqual(['2']);
    expect((await call('GET', '/admin/activity?limit=1', BOSS)).body.total).toBe(3);
  });

  it('says whether the report can still be opened', async () => {
    report('A', 'approved');
    tables.staff_log.length = 0;
    tables.staff_log.push(
      { id: '1', staff_id: MOD, action: 'report_approved', report_id: 'A', created_at: '2026-12-22' },
      { id: '2', staff_id: MOD, action: 'report_approved', report_id: 'gone', created_at: '2026-12-21' },
      { id: '3', staff_id: BOSS, action: 'account_blocked', report_id: null, created_at: '2026-12-20' },
    );
    const { items } = (await call('GET', '/admin/activity', BOSS)).body;
    expect(items.map((r: any) => [r.id, r.report_exists])).toEqual([['1', true], ['2', false], ['3', false]]);
  });

  it('is for managers only', async () => {
    expect((await call('GET', '/admin/activity', MOD)).status).toBe(403);
    expect((await call('GET', '/admin/activity', 'ann')).status).toBe(403);
  });
});

describe('before the database has the table (migration 0024), or when it fails', () => {
  it('the work goes on, and the page says it is not ready', async () => {
    broken.staff_log = { code: 'PGRST205', message: "Could not find the table 'public.staff_log' in the schema cache" };
    report('A', 'pending');
    expect((await call('POST', '/admin/reports/A/review', MOD, { decision: 'approve' })).status).toBe(200);
    expect((await call('GET', '/admin/activity', BOSS)).body).toEqual({ items: [], total: 0, ready: false });
  });
  it('another database problem does not undo the decision, but reading the log says so', async () => {
    broken.staff_log = { code: '57014', message: 'timeout' };
    report('A', 'pending');
    expect((await call('POST', '/admin/reports/A/review', MOD, { decision: 'approve' })).status).toBe(200);
    expect(tables.reports[0].status).toBe('approved');
    expect((await call('GET', '/admin/activity', BOSS)).status).toBe(500);
  });
});
