import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase.js', async () => (await import('./helpers/fakeDb.js')).supabaseMock);
vi.mock('@supabase/supabase-js', async () => ({ createClient: (await import('./helpers/fakeDb.js')).signInClient }));
vi.mock('../src/config.js', () => ({ env: () => ({ SUPABASE_URL: 'http://x', SUPABASE_SERVICE_ROLE_KEY: 'k', AUTO_APPROVE_REPORTS: false }) }));
vi.mock('../src/matching/queue.js', () => ({ enqueueAnalysis: () => {}, enqueueMatching: () => {} }));
const told: { to: string; text: string; data: any }[] = [];
vi.mock('../src/services/notify.js', () => ({ notify: async (to: string, n: any) => void told.push({ to, text: n.text('ar').body, data: n.data }) }));
vi.mock('express-rate-limit', () => ({ default: () => (_req: any, _res: any, next: any) => next() }));

// The real sign-in checks, with a stand-in database.
const { accounts, broken, tables, tokenOf } = await import('./helpers/fakeDb.js');
const { adminRouter } = await import('../src/routes/admin.js');
const { reportsRouter } = await import('../src/routes/reports.js');
const { claimsRouter } = await import('../src/routes/claims.js');
const { meRouter } = await import('../src/routes/me.js');
const { HttpError } = await import('../src/lib/errors.js');

const app = express();
app.use(express.json(), reportsRouter, claimsRouter, meRouter, adminRouter);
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
const staff = (id: string, level: string) => {
  person(id, { role: 'admin' });
  tables.staff_accounts.push({ id, username: id, level, must_change_password: false });
};
const report = (id: string, user_id: string, status: string, type = 'found') =>
  tables.reports.push({ id, user_id, type, status, title: `عنوان ${id}`, description: '', photos: [], ai_status: 'done', event_date: '2026-12-15', created_at: '2026-12-15' });
const claim = (id: string, report_id: string, requester_id: string, status: string, requester_report_id: string | null = null) => {
  tables.claims.push({ id, report_id, requester_id, status, requester_report_id, decision_note: null });
  tables.conversations.push({ id: `chat-${id}`, report_id, initiator_id: requester_id });
};
const statusOf = (id: string) => [...tables.reports, ...tables.claims].find((r) => r.id === id)?.status;
const block = () => call('PATCH', '/admin/users/bad', 'boss', { is_blocked: true });

beforeEach(() => {
  for (const t of Object.values(tables)) t.length = 0;
  for (const k of Object.keys(broken)) delete broken[k];
  accounts.length = 0;
  told.length = 0;
  staff('boss', 'manager');
  for (const p of ['bad', 'ann', 'ben', 'cat', 'dan']) person(p);
});

describe('blocking an account (S-08)', () => {
  /** "bad" found F (ann's request accepted, ben waits), asked for ann's L1 and cat's L2, and waits on dan's L3. */
  const busy = () => {
    report('F', 'bad', 'matched');
    report('P', 'bad', 'pending');
    report('A', 'bad', 'approved');
    report('old', 'bad', 'returned');
    report('shut', 'bad', 'closed');
    report('LA', 'ann', 'matched', 'lost');
    claim('c1', 'F', 'ann', 'approved', 'LA');
    claim('c2', 'F', 'ben', 'pending');
    report('L2', 'cat', 'matched', 'lost');
    claim('c3', 'L2', 'bad', 'approved'); // without a report of its own
    report('L3', 'dan', 'approved', 'lost');
    claim('c4', 'L3', 'bad', 'pending');
  };

  it('hides every open report, also one with an accepted request', async () => {
    busy();
    expect((await block()).status).toBe(200);
    expect(['F', 'P', 'A'].map(statusOf)).toEqual(['rejected', 'rejected', 'rejected']);
    expect(['old', 'shut'].map(statusOf)).toEqual(['returned', 'closed']); // the record stays
    expect((await call('GET', '/reports/F', 'ann')).status).toBe(404);
  });

  it('ends the requests and chats on both sides, and the other reports go on', async () => {
    busy();
    await block();
    expect(['c1', 'c2', 'c3', 'c4'].map(statusOf)).toEqual(['cancelled', 'rejected', 'cancelled', 'cancelled']);
    expect(['LA', 'L2', 'L3'].map(statusOf)).toEqual(['approved', 'approved', 'approved']);
  });

  it('tells the people who were in touch, once, with the reason', async () => {
    busy();
    await block();
    expect(told.map((t) => t.to).sort()).toEqual(['ann', 'ben', 'cat']);
    const to = (p: string) => told.find((t) => t.to === p)!;
    for (const p of ['ann', 'cat']) expect(to(p).text).toContain('أوقفت الإدارة حساب الطرف الآخر');
    expect(to('cat').text).toContain('عنوان L2');
    expect(to('cat').text).toContain('بلاغك ما زال منشوراً');
    expect(to('cat').data.conversation_id).toBe('chat-c3');
    expect(to('ann').text).not.toContain('بلاغك ما زال منشوراً');
  });

  it('a report with another accepted request stays matched', async () => {
    report('L2', 'cat', 'matched', 'lost');
    claim('c3', 'L2', 'bad', 'approved');
    claim('c5', 'L2', 'ben', 'approved');
    await block();
    expect([statusOf('L2'), statusOf('c5')]).toEqual(['matched', 'approved']);
  });

  it('the block of a reported account does the same', async () => {
    busy();
    tables.user_reports.push({ id: 'u1', reported_id: 'bad', reporter_id: 'ann', status: 'open' });
    expect((await call('POST', '/admin/user-reports/u1', 'boss', { action: 'block' })).status).toBe(200);
    expect([statusOf('F'), statusOf('c3')]).toEqual(['rejected', 'cancelled']);
    expect(tables.user_reports[0].status).toBe('resolved');
  });

  it('blocking twice tells nobody again', async () => {
    busy();
    await block();
    const n = told.length;
    expect((await block()).status).toBe(200);
    expect(told).toHaveLength(n);
  });

  it('a blocked person can write nothing', async () => {
    busy();
    await block();
    const tries = [
      call('POST', '/reports/L3/claims', 'bad', { message: 'هذا غرضي فعلاً' }),
      call('POST', '/claims/c1/handover-code', 'bad'),
      call('POST', '/claims/c2/decision', 'bad', { decision: 'approve' }),
      call('POST', '/reports/L3/flag', 'bad', { reason: 'إزعاج' }),
      call('PATCH', '/me', 'bad', { display_name: 'اسم آخر' }),
    ];
    expect((await Promise.all(tries)).map((r) => r.status)).toEqual([403, 403, 403, 403, 403]);
    expect((await call('GET', '/reports/mine', 'bad')).status).toBe(200); // reading still works
  });
});

describe('when the database does not answer (S-13)', () => {
  const missing = { code: 'PGRST205', message: "Could not find the table 'public.staff_accounts' in the schema cache" };

  it('a moderator does not become a manager', async () => {
    staff('mod', 'moderator');
    report('R', 'ann', 'pending');
    broken.staff_accounts = missing;
    for (const r of [
      await call('GET', '/admin/users', 'mod'),
      await call('PATCH', '/admin/users/ann', 'mod', { is_blocked: true }),
      await call('DELETE', '/reports/R', 'mod'),
      await call('GET', '/admin/stats', 'mod'),
    ])
      expect(r.status).toBe(500);
    expect(statusOf('R')).toBe('pending');
    expect(tables.profiles.find((p) => p.id === 'ann')!.is_blocked).toBe(false);
    delete broken.staff_accounts;
    expect((await call('GET', '/admin/users', 'mod')).status).toBe(403);
  });

  it('a blocked person does not get back in', async () => {
    await block();
    broken.profiles = { code: '57014', message: 'timeout' };
    expect((await call('POST', '/reports/x/flag', 'bad', { reason: 'إزعاج' })).status).toBe(500);
  });
});

describe('lifting a block', () => {
  const unblock = () => call('PATCH', '/admin/users/bad', 'boss', { is_blocked: false });

  it('brings back the reports the block took down, for a moderator to look at again', async () => {
    report('A', 'bad', 'approved');
    report('M', 'bad', 'matched', 'lost');
    report('P', 'bad', 'pending');
    report('old', 'bad', 'returned');
    report('shut', 'bad', 'closed');
    report('fake', 'bad', 'rejected');
    tables.reports.find((r) => r.id === 'fake').rejection_reason = 'Fake post';
    await block();
    expect(['A', 'M', 'P'].map(statusOf)).toEqual(['rejected', 'rejected', 'rejected']);

    const res = await unblock();
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ is_blocked: false, reports_back: 3 });
    expect(tables.profiles.find((p) => p.id === 'bad').is_blocked).toBe(false);
    for (const id of ['A', 'M', 'P']) expect(tables.reports.find((r) => r.id === id)).toMatchObject({ status: 'pending', rejection_reason: null });
    // Not the block's doing: it stays as it was.
    expect(['old', 'shut', 'fake'].map(statusOf)).toEqual(['returned', 'closed', 'rejected']);
  });

  it('does not bring back the requests and chats the block ended', async () => {
    report('F', 'bad', 'matched');
    report('LA', 'ann', 'matched', 'lost');
    claim('c1', 'F', 'ann', 'approved', 'LA');
    await block();
    await unblock();
    expect(statusOf('F')).toBe('pending');
    expect(statusOf('c1')).not.toBe('approved');
  });

  it('is the person again: they can publish and report', async () => {
    report('L3', 'dan', 'approved', 'lost');
    await block();
    await unblock();
    expect((await call('POST', '/reports/L3/flag', 'bad', { reason: 'إزعاج' })).status).toBe(201);
  });
});
