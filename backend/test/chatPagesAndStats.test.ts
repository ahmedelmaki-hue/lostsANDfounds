import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase.js', async () => (await import('./helpers/fakeDb.js')).supabaseMock);
vi.mock('../src/config.js', () => ({ env: () => ({}) }));
vi.mock('../src/middleware/auth.js', () => {
  const signedIn = (req: any, _res: any, next: any) => {
    req.user = { id: String(req.headers['x-user']), role: 'user', staff: null };
    next();
  };
  const pass = (_req: any, _res: any, next: any) => next();
  return { requireAuth: signedIn, requireAdmin: pass, requireManager: pass, requireNotBlocked: pass };
});
vi.mock('../src/services/notify.js', () => ({ notify: async () => {} }));
vi.mock('../src/matching/queue.js', () => ({ enqueueAnalysis: () => {}, enqueueMatching: () => {} }));

const { tables, functions } = await import('./helpers/fakeDb.js');
const { conversationsRouter } = await import('../src/routes/conversations.js');
const { adminRouter } = await import('../src/routes/admin.js');
const { HttpError } = await import('../src/lib/errors.js');

const app = express();
app.use(express.json(), conversationsRouter, adminRouter);
app.use((err: any, _req: any, res: any, _next: any) => void res.status(err instanceof HttpError ? err.status : 500).json({ error: err.message }));
const server = app.listen(0);
afterAll(() => void server.close());
const get = async (path: string, user = 'a') => {
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { headers: { 'x-user': user } });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
};

beforeEach(() => {
  for (const t of Object.values(tables)) t.length = 0;
});

describe('messages of a long chat (A-04)', () => {
  const at = (i: number) => new Date(Date.UTC(2026, 11, 1) + i * 60_000).toISOString();
  beforeEach(() => {
    tables.conversations.push({ id: 'c', report_owner_id: 'a', initiator_id: 'b', report_id: 'r' });
    tables.messages = Array.from({ length: 450 }, (_, i) => ({ id: `m${i}`, conversation_id: 'c', sender_id: i % 2 ? 'a' : 'b', body: `${i}`, created_at: at(i) }));
  });
  const numbers = (r: any) => r.body.map((m: any) => Number(m.body));

  it('opens with the newest 200, oldest first', async () => {
    const n = numbers(await get('/conversations/c/messages'));
    expect([n.length, n[0], n.at(-1)]).toEqual([200, 250, 449]);
  });
  it('pages upwards reach the first message without a gap', async () => {
    const seen = new Set<number>();
    let path = '/conversations/c/messages';
    for (let i = 0; i < 5; i++) {
      const r = await get(path);
      numbers(r).forEach((n: number) => seen.add(n));
      path = `/conversations/c/messages?before=${encodeURIComponent(r.body[0].created_at)}`;
    }
    expect(seen.size).toBe(450);
  });
  it('asks for what is new, with another message of the same instant', async () => {
    expect(numbers(await get(`/conversations/c/messages?after=${at(448)}`))).toEqual([448, 449]);
    tables.messages.push({ id: 'same', conversation_id: 'c', sender_id: 'b', body: '1000', created_at: at(449) });
    expect(numbers(await get(`/conversations/c/messages?after=${at(449)}`)).sort()).toEqual([1000, 449]);
  });
  it('is for the two people of the chat only', async () => {
    expect((await get('/conversations/c/messages', 'x')).status).toBeGreaterThanOrEqual(400);
  });
});

describe('returned items on the overview (B-05)', () => {
  const report = (type: string, status: string) => tables.reports.push({ id: `r${tables.reports.length}`, type, status, lat: null, lng: null });
  const totals = async () => {
    const count = (f: (r: any) => boolean) => tables.reports.filter(f).length;
    functions.admin_stats = () => ({ totals: { lost: count((r) => r.type === 'lost'), returned: count((r) => r.status === 'returned') } });
    const r = await get('/admin/stats');
    if (r.status !== 200) throw new Error(JSON.stringify(r));
    return r.body.totals;
  };

  it('a handover between two reports is one item, and only lost reports count for the rate', async () => {
    for (let i = 0; i < 2; i++) report('lost', 'approved');
    report('lost', 'returned');
    report('found', 'returned');
    tables.claims.push({ id: 'c', status: 'returned' }, { id: 'd', status: 'cancelled' });
    // Before: 2 returned of 3 lost = 67%. Really one of three.
    expect(await totals()).toEqual({ lost: 3, returned: 2, returned_lost: 1, returned_items: 1 });
  });
  it('an item found by someone whose owner had no report is an item, but no returned lost report', async () => {
    report('found', 'returned');
    tables.claims.push({ id: 'c', status: 'returned' });
    expect(await totals()).toMatchObject({ lost: 0, returned_lost: 0, returned_items: 1 });
  });
  it('the rate never passes 100%', async () => {
    for (let i = 0; i < 4; i++) {
      report('lost', 'returned');
      report('found', 'returned');
    }
    const t = await totals();
    expect(t.returned_lost / t.lost).toBe(1);
    expect(t.returned_items).toBe(4); // also when the requests are gone
  });
});
