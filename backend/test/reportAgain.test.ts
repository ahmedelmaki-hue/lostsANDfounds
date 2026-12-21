import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase.js', async () => (await import('./helpers/fakeDb.js')).supabaseMock);
vi.mock('@supabase/supabase-js', async () => ({ createClient: (await import('./helpers/fakeDb.js')).signInClient }));
vi.mock('../src/config.js', () => ({ env: () => ({ SUPABASE_URL: 'http://x', SUPABASE_SERVICE_ROLE_KEY: 'k', AUTO_APPROVE_REPORTS: false }) }));
vi.mock('../src/matching/queue.js', () => ({ enqueueAnalysis: () => {}, enqueueMatching: () => {} }));
vi.mock('../src/services/notify.js', () => ({ notify: async () => {} }));
vi.mock('express-rate-limit', () => ({ default: () => (_req: any, _res: any, next: any) => next() }));

// The real sign-in checks and routes, with a stand-in database that keeps one report per person.
const { accounts, latency, tables, tokenOf } = await import('./helpers/fakeDb.js');
const { adminRouter } = await import('../src/routes/admin.js');
const { reportsRouter } = await import('../src/routes/reports.js');
const { conversationsRouter } = await import('../src/routes/conversations.js');
const { HttpError } = await import('../src/lib/errors.js');

const app = express();
app.use(express.json(), reportsRouter, conversationsRouter, adminRouter);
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

const person = (id: string, o: any = {}) => {
  accounts.push({ id, email: '', password: '', phone_confirmed_at: '2026-01-01' });
  tables.profiles.push({ id, display_name: id, role: 'user', is_blocked: false, ...o });
};

beforeEach(() => {
  for (const t of Object.values(tables)) t.length = 0;
  accounts.length = 0;
  latency.on = false;
  person('boss', { role: 'admin' });
  tables.staff_accounts.push({ id: 'boss', username: 'boss', level: 'manager', must_change_password: false });
  person('ann');
  person('ben');
  tables.reports.push({ id: 'R', user_id: 'ben', type: 'found', status: 'approved', title: 'محفظة', description: '', photos: [], ai_status: 'done', event_date: '2026-12-15', created_at: '2026-12-15' });
  tables.conversations.push({ id: 'chat', report_owner_id: 'ben', initiator_id: 'ann', report_id: 'R' });
});

const flagPost = (reason = 'منشور مزيّف أو احتيالي') => call('POST', '/reports/R/flag', 'ann', { reason });
const reportBen = (reason = 'fraud', details?: string) => call('POST', '/conversations/chat/report-user', 'ann', { reason, details, include_chat: true });

describe('reporting a post again', () => {
  it('is refused while the earlier report is still open', async () => {
    expect((await flagPost()).status).toBe(201);
    const again = await flagPost('يطلب مالًا');
    expect(again.status).toBe(409);
    expect(again.body.error).toBe('You already reported this post');
    expect(tables.flags).toHaveLength(1);
    expect(tables.flags[0].reason).toBe('منشور مزيّف أو احتيالي');
  });

  it('is accepted once the administrators ignored the earlier one: the same report opens again', async () => {
    await flagPost();
    tables.flags[0].created_at = '2026-12-01T00:00:00.000Z';
    expect((await call('POST', `/admin/flags/${tables.flags[0].id}`, 'boss', { action: 'dismiss' })).status).toBe(200);
    expect(tables.flags[0].status).toBe('dismissed');

    expect((await flagPost('يطلب مالًا: طلب مني تحويل')).status).toBe(201);
    expect(tables.flags).toHaveLength(1);
    expect(tables.flags[0]).toMatchObject({ status: 'open', reason: 'يطلب مالًا: طلب مني تحويل' });
    expect(tables.flags[0].created_at > '2026-12-01T00:00:00.000Z').toBe(true); // back at the top of the dashboard
    const open = await call('GET', '/admin/flags?status=open', 'boss');
    expect(open.body.map((f: any) => f.reason)).toEqual(['يطلب مالًا: طلب مني تحويل']);
  });

  it('two reports sent at once after a dismissal open it only once', async () => {
    await flagPost();
    tables.flags[0].status = 'dismissed';
    latency.on = true;
    const both = await Promise.all([flagPost('سبب أول'), flagPost('سبب ثاني')]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(tables.flags).toHaveLength(1);
    expect(tables.flags[0].status).toBe('open');
  });
});

describe('reporting a person again', () => {
  it('is refused while the earlier report is still open', async () => {
    expect((await reportBen()).status).toBe(201);
    const again = await reportBen('abuse');
    expect(again.status).toBe(409);
    expect(again.body.error).toBe('You already reported this user.');
    expect(tables.user_reports).toHaveLength(1);
  });

  it('is accepted once the administrators ignored the earlier one, with the new reason and details', async () => {
    await reportBen();
    expect((await call('POST', `/admin/user-reports/${tables.user_reports[0].id}`, 'boss', { action: 'dismiss' })).status).toBe(200);
    expect(tables.user_reports[0].status).toBe('dismissed');

    expect((await reportBen('other', 'رجع يطلب فلوس بعد التسليم')).status).toBe(201);
    expect(tables.user_reports).toHaveLength(1);
    expect(tables.user_reports[0]).toMatchObject({ status: 'open', reason: 'other', details: 'رجع يطلب فلوس بعد التسليم', include_chat: true, reported_id: 'ben' });
  });

  it('is accepted again after a report that was settled (resolved)', async () => {
    await reportBen();
    tables.user_reports[0].status = 'resolved';
    expect((await reportBen('abuse')).status).toBe(201);
    expect(tables.user_reports[0]).toMatchObject({ status: 'open', reason: 'abuse' });
  });
});
