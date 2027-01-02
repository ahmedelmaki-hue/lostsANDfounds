import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase.js', async () => (await import('./helpers/fakeDb.js')).supabaseMock);
vi.mock('@supabase/supabase-js', async () => ({ createClient: (await import('./helpers/fakeDb.js')).signInClient }));
vi.mock('../src/config.js', () => ({ env: () => ({ SUPABASE_URL: 'http://x', SUPABASE_SERVICE_ROLE_KEY: 'k', AUTO_APPROVE_REPORTS: false }) }));
vi.mock('../src/matching/queue.js', () => ({ enqueueAnalysis: () => {}, enqueueMatching: () => {} }));
const told: { to: string; title: string; body: string }[] = [];
vi.mock('../src/services/notify.js', () => ({ notify: async (to: string, n: any) => void told.push({ to, ...n.text('ar') }) }));
vi.mock('express-rate-limit', () => ({ default: () => (_req: any, _res: any, next: any) => next() }));

// The real sign-in checks and routes, with a stand-in database.
const { accounts, broken, tables, tokenOf } = await import('./helpers/fakeDb.js');
const { adminRouter } = await import('../src/routes/admin.js');
const { claimsRouter } = await import('../src/routes/claims.js');
const { conversationsRouter } = await import('../src/routes/conversations.js');
const { HttpError } = await import('../src/lib/errors.js');

const app = express();
app.use(express.json(), claimsRouter, conversationsRouter, adminRouter);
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
const report = (id: string, user_id: string, status: string, type = 'found') =>
  tables.reports.push({ id, user_id, type, status, title: `عنوان ${id}`, description: '', photos: [], ai_status: 'done', event_date: '2026-12-15', created_at: '2026-12-15' });
const statusOf = (id: string) => [...tables.reports, ...tables.claims].find((r) => r.id === id)?.status;
const say = (as: string, body = 'مرحبا') => call('POST', '/conversations/chat/messages', as, { body });
const block = (as = 'ann', body: unknown = {}) => call('POST', '/conversations/chat/block', as, body);

/** ann found F; ben lost L and his request on F was accepted (chat open). ben also waits on ann's G. */
beforeEach(() => {
  for (const t of Object.values(tables)) t.length = 0;
  for (const k of Object.keys(broken)) delete broken[k];
  accounts.length = 0;
  told.length = 0;
  person('boss', { role: 'admin' });
  tables.staff_accounts.push({ id: 'boss', username: 'boss', level: 'manager', must_change_password: false });
  for (const p of ['ann', 'ben', 'cat']) person(p);
  report('F', 'ann', 'matched');
  report('L', 'ben', 'matched', 'lost');
  report('G', 'ann', 'approved');
  report('H', 'ann', 'approved');
  report('B2', 'ben', 'approved');
  tables.claims.push({ id: 'c1', report_id: 'F', requester_id: 'ben', requester_report_id: 'L', status: 'approved', created_at: '2026-12-16' });
  tables.claims.push({ id: 'c2', report_id: 'G', requester_id: 'ben', requester_report_id: null, status: 'pending', created_at: '2026-12-16' });
  tables.conversations.push({ id: 'chat', report_id: 'F', report_owner_id: 'ann', initiator_id: 'ben', last_message_at: '2026-12-16' });
});

describe('numbers in a chat message', () => {
  it('a phone number reaches the chat but not the notification; an ID number reaches neither', async () => {
    expect((await say('ann', 'رقمي 0912345678 وبطاقتي 119850123456')).body.body).toBe('رقمي 0912345678 وبطاقتي [number hidden]');
    expect(tables.messages[0].body).not.toContain('119850123456');
    expect(told[0]).toMatchObject({ to: 'ben', body: 'رقمي [number hidden] وبطاقتي [number hidden]' });
  });
});

describe('blocking from the chat', () => {
  it('closes the chat for both, ends the requests between them, and tells the other only that the chat closed', async () => {
    const res = await block();
    expect(res.status).toBe(201);
    expect(tables.user_blocks).toMatchObject([{ blocker_id: 'ann', blocked_id: 'ben', conversation_id: 'chat' }]);
    expect(tables.claims.find((c) => c.id === 'c1')).toMatchObject({ status: 'cancelled', decision_note: 'Chat closed' });
    expect(tables.claims.find((c) => c.id === 'c2')).toMatchObject({ status: 'rejected', decision_note: 'Chat closed' });
    // Both reports are published again, for other people's requests.
    expect([statusOf('F'), statusOf('L')]).toEqual(['approved', 'approved']);

    expect(told).toHaveLength(1);
    expect(told[0].to).toBe('ben');
    expect(told[0].title).toBe('أُغلقت المحادثة');
    expect(told[0].body).not.toMatch(/حظر/);

    expect((await say('ben')).body.error).toBe('This chat is closed.');
    expect((await say('ann')).status).toBe(409);
    expect(tables.messages ?? []).toHaveLength(0);
  });

  it('the one who blocked sees it as theirs; the other sees a closed chat, not a block', async () => {
    await block();
    expect((await call('GET', '/conversations/chat', 'ann')).body.block).toBe('mine');
    expect((await call('GET', '/conversations/chat', 'ben')).body.block).toBe('closed');
    expect((await call('GET', '/conversations/chat', 'cat')).status).toBe(403);
  });

  it('stops new requests both ways, and the handover code', async () => {
    await block();
    const fromBen = await call('POST', '/reports/H/claims', 'ben', { message: 'هذا غرضي فعلاً' });
    expect(fromBen.status).toBe(409);
    expect(fromBen.body.error).toBe('You cannot send a request on this report.');
    const fromAnn = await call('POST', '/reports/B2/claims', 'ann', { message: 'وجدت غرضك' });
    expect(fromAnn.body.error).toBe('You blocked this person. Unblock them from your profile to send a request.');
    // ben receives the item from ann's found report: he would show the code.
    expect((await call('POST', '/claims/c1/handover-code', 'ben')).status).toBe(409);
    // Other people are not affected.
    expect((await call('POST', '/reports/H/claims', 'cat', { message: 'هذا غرضي فعلاً' })).status).toBe(201);
  });

  it('either side can block, and blocking again changes nothing', async () => {
    expect((await block('ben')).status).toBe(201);
    expect((await block('ben')).status).toBe(201);
    expect(tables.user_blocks).toHaveLength(1);
    expect(told.map((t) => t.to)).toEqual(['ann']);
  });

  it('can report the person at the same time, also when an earlier report is still open', async () => {
    const res = await block('ann', { report: { reason: 'fraud', details: 'طلب فلوس', include_chat: true } });
    expect(res.status).toBe(201);
    expect(tables.user_reports).toMatchObject([{ reported_id: 'ben', reporter_id: 'ann', reason: 'fraud', include_chat: true, status: 'open' }]);

    tables.user_blocks.length = 0;
    expect((await block('ann', { report: { reason: 'abuse' } })).status).toBe(201);
    expect(tables.user_reports).toHaveLength(1);
    // "Something else" still needs words, and then nothing is blocked.
    tables.user_blocks.length = 0;
    expect((await block('ann', { report: { reason: 'other' } })).status).toBe(400);
    expect(tables.user_blocks).toHaveLength(0);
  });

  it('the dashboard sees how many people blocked an account', async () => {
    await block();
    tables.conversations.push({ id: 'chat2', report_id: 'H', report_owner_id: 'cat', initiator_id: 'ben' });
    await call('POST', '/conversations/chat2/block', 'cat');
    const users = await call('GET', '/admin/users', 'boss');
    expect(users.body.find((u: any) => u.id === 'ben').blocked_by).toBe(2);
    expect(users.body.find((u: any) => u.id === 'ann').blocked_by).toBe(0);
  });
});

describe('lifting a block', () => {
  it('lists the people I blocked and lifts one; the old chat stays closed, a new request works', async () => {
    await block();
    const list = await call('GET', '/blocks', 'ann');
    expect(list.body).toMatchObject([{ user_id: 'ben', display_name: 'ben' }]);
    expect((await call('GET', '/blocks', 'ben')).body).toEqual([]);

    // Only the one who blocked can lift it.
    expect((await call('DELETE', '/blocks/ann', 'ben')).status).toBe(204);
    expect(tables.user_blocks).toHaveLength(1);

    expect((await call('DELETE', '/blocks/ben', 'ann')).status).toBe(204);
    expect(tables.user_blocks).toHaveLength(0);
    expect((await call('GET', '/conversations/chat', 'ben')).body.block).toBeNull();
    expect((await say('ben')).body.error).toBe('This request has ended. This chat is now read-only.');
    expect((await call('POST', '/reports/H/claims', 'ben', { message: 'هذا غرضي فعلاً' })).status).toBe(201);
  });
});

describe('before the database has the blocks table (migration 0022)', () => {
  it('chats work as before, and blocking says it is not ready', async () => {
    broken.user_blocks = { code: 'PGRST205', message: "Could not find the table 'public.user_blocks' in the schema cache" };
    expect((await say('ben')).status).toBe(201);
    expect((await call('GET', '/conversations/chat', 'ann')).body.block).toBeNull();
    expect((await block()).status).toBe(503);
    expect(statusOf('c1')).toBe('approved');
    expect((await call('GET', '/blocks', 'ann')).body).toEqual([]);
    expect((await call('GET', '/admin/users', 'boss')).status).toBe(200);
  });
});
