import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase.js', async () => (await import('./helpers/fakeDb.js')).supabaseMock);
vi.mock('../src/config.js', () => ({ env: () => ({ AUTO_APPROVE_REPORTS: false }) }));
vi.mock('../src/matching/queue.js', () => ({ enqueueAnalysis: () => {}, enqueueMatching: () => {} }));
vi.mock('../src/middleware/auth.js', () => {
  const signedIn = (req: any, _res: any, next: any) => {
    const id = String(req.headers['x-user'] ?? 'admin');
    req.user = { id, role: id === 'admin' ? 'admin' : 'user', staff: id === 'admin' ? { level: 'manager', username: 'boss', mustChange: false } : null };
    next();
  };
  const pass = (_req: any, _res: any, next: any) => next();
  return { requireAuth: signedIn, requireAdmin: pass, requireManager: pass, requireNotBlocked: pass, optionalAuth: signedIn };
});
const told: { to: string; type: string; text: string }[] = [];
vi.mock('../src/services/notify.js', () => ({ notify: async (to: string, n: any) => void told.push({ to, type: n.type, text: n.text('ar').body }) }));

const { tables } = await import('./helpers/fakeDb.js');
const { adminRouter } = await import('../src/routes/admin.js');
const { reportsRouter } = await import('../src/routes/reports.js');
const { HttpError } = await import('../src/lib/errors.js');

const app = express();
app.use(express.json(), reportsRouter, adminRouter);
app.use((err: any, _req: any, res: any, _next: any) => void res.status(err instanceof HttpError ? err.status : 500).json({ error: err.message }));
const server = app.listen(0);
afterAll(() => void server.close());
const call = async (method: string, path: string, body?: unknown, user = 'admin') => {
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { method, headers: { 'content-type': 'application/json', 'x-user': user }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: res.status === 204 ? null : ((await res.json()) as any) };
};
const approve = (id = 'R') => call('POST', `/admin/reports/${id}/review`, { decision: 'approve' });
const reject = (id = 'R') => call('POST', `/admin/reports/${id}/review`, { decision: 'reject', reason: 'بلاغ مزيف' });
const remove = (id = 'R', user = 'admin') => call('DELETE', `/reports/${id}`, undefined, user);

const report = (id: string, status: string, o: any = {}) => tables.reports.push({ id, user_id: `owner-${id}`, type: 'found', title: id, status, ai_status: 'done', photos: [], event_date: '2026-12-15', created_at: '2026-12-15', ...o });
const statusOf = (id: string) => tables.reports.find((r) => r.id === id)?.status;
/** Someone with the lost report L talks to the owner of R about it. */
const withChat = () => {
  report('R', 'matched');
  report('L', 'matched', { type: 'lost', user_id: 'asker' });
  tables.claims.push({ id: 'c1', report_id: 'R', requester_id: 'asker', requester_report_id: 'L', status: 'approved' });
  tables.claims.push({ id: 'c2', report_id: 'R', requester_id: 'waiting', requester_report_id: null, status: 'pending' });
  tables.conversations.push({ id: 'chat', report_id: 'R', initiator_id: 'asker' });
};

beforeEach(() => {
  for (const t of Object.values(tables)) t.length = 0;
  told.length = 0;
});

describe('accepting a report', () => {
  it.each(['pending', 'rejected'])('%s: yes', async (status) => {
    report('R', status);
    expect((await approve()).status).toBe(200);
    expect(statusOf('R')).toBe('approved');
  });
  it.each(['closed', 'returned', 'matched', 'approved'])('%s: no, and nobody is told', async (status) => {
    report('R', status);
    expect((await approve()).status).toBe(409);
    expect(statusOf('R')).toBe(status);
    expect(told).toEqual([]);
  });
});

describe('rejecting a report', () => {
  it.each(['pending', 'approved', 'matched', 'closed'])('%s: yes, and its owner gets the reason', async (status) => {
    report('R', status);
    expect((await reject()).status).toBe(200);
    expect(statusOf('R')).toBe('rejected');
    expect(told).toEqual([{ to: 'owner-R', type: 'report_rejected', text: expect.stringContaining('بلاغ مزيف') }]);
  });
  it('returned: no, not from a flag either', async () => {
    report('R', 'returned');
    tables.flags.push({ id: 'f', report_id: 'R', status: 'open' });
    expect((await reject()).status).toBe(409);
    expect((await call('POST', '/admin/flags/f', { action: 'remove_report' })).status).toBe(409);
    expect(statusOf('R')).toBe('returned');
    expect(tables.flags[0].status).toBe('open');
    expect(told).toEqual([]);
  });
  it('with a chat: the requests end, everyone is told, and the other report looks for matches again', async () => {
    withChat();
    expect((await reject()).status).toBe(200);
    expect(tables.claims.map((c) => c.status)).toEqual(['cancelled', 'rejected']);
    expect(statusOf('L')).toBe('approved');
    expect(tables.conversations).toHaveLength(1); // stays on record
    expect(told.map((x) => x.to).sort()).toEqual(['asker', 'owner-R', 'waiting']);
    expect(told.find((x) => x.to === 'asker')!.text).toContain('أزالت الإدارة');
  });
});

describe('deleting a report', () => {
  it.each(['pending', 'approved', 'rejected', 'closed'])('%s without a chat: yes', async (status) => {
    report('R', status);
    expect((await remove()).status).toBe(204);
    expect(tables.reports).toEqual([]);
  });
  it('returned: no', async () => {
    report('R', 'returned');
    expect((await remove()).status).toBe(409);
    expect((await remove('R', 'owner-R')).status).toBe(409);
    expect(statusOf('R')).toBe('returned');
  });
  it('with a chat: no, not even after it was rejected', async () => {
    withChat();
    expect((await remove()).body.error).toContain('Reject it instead');
    await reject();
    expect((await remove()).status).toBe(409);
    expect(tables.conversations).toHaveLength(1);
  });
  it('people waiting for an answer are told who removed it', async () => {
    report('R', 'approved');
    tables.claims.push({ id: 'c', report_id: 'R', requester_id: 'waiting', status: 'pending' });
    expect((await remove()).status).toBe(204);
    expect(told).toEqual([{ to: 'waiting', type: 'claim_decision', text: expect.stringContaining('الإدارة') }]);
  });
  it('somebody else: no', async () => {
    report('R', 'approved');
    expect((await remove('R', 'stranger')).status).toBe(403);
  });
});

it('the review page is told what it may offer', async () => {
  withChat();
  report('D', 'returned');
  report('P', 'pending');
  const of = async (id: string) => (({ delete_block, open_chats }) => ({ delete_block, open_chats }))((await call('GET', `/admin/reports/${id}`)).body);
  expect(await of('R')).toEqual({ delete_block: 'chat', open_chats: 1 });
  expect(await of('D')).toEqual({ delete_block: 'returned', open_chats: 0 });
  expect(await of('P')).toEqual({ delete_block: null, open_chats: 0 });
});
