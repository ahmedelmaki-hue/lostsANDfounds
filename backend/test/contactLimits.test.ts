import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase.js', async () => (await import('./helpers/fakeDb.js')).supabaseMock);
vi.mock('../src/config.js', () => ({ env: () => ({ AUTO_APPROVE_REPORTS: false }) }));
vi.mock('../src/matching/queue.js', () => ({ enqueueAnalysis: () => {}, enqueueMatching: () => {} }));
vi.mock('../src/middleware/auth.js', () => {
  const signedIn = (req: any, _res: any, next: any) => {
    req.user = { id: String(req.headers['x-user']), role: 'user', staff: null, displayName: 'x' };
    next();
  };
  const pass = (_req: any, _res: any, next: any) => next();
  return { requireAuth: signedIn, requireNotBlocked: pass, requireAdmin: pass, requireManager: pass };
});
const told: string[] = [];
vi.mock('../src/services/notify.js', () => ({ notify: async (to: string, n: any) => void told.push(`${to}:${n.type}`) }));

const { tables } = await import('./helpers/fakeDb.js');
const { claimsRouter } = await import('../src/routes/claims.js');
const { conversationsRouter } = await import('../src/routes/conversations.js');
const { reportsRouter } = await import('../src/routes/reports.js');
const { HttpError } = await import('../src/lib/errors.js');
const { contactState, refusalText, WAIT_MS } = await import('../src/services/contactLimits.js');

const app = express();
app.use(express.json(), claimsRouter, conversationsRouter, reportsRouter);
app.use((err: any, _req: any, res: any, _next: any) => void res.status(err instanceof HttpError ? err.status : 500).json({ error: err.message }));
const server = app.listen(0);
afterAll(() => void server.close());
const call = async (method: string, path: string, user: string, body?: unknown, lang = 'ar') => {
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-user': user, 'accept-language': lang },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: (await res.json()) as any };
};
const send = (report = 'F', user = 'me', lang = 'ar') => call('POST', `/reports/${report}/claims`, user, { message: 'خدش صغير في الخلف' }, lang);
const answer = (id: string, decision: 'approve' | 'reject') => call('POST', `/claims/${id}/decision`, 'finder', { decision });
const cancel = (id: string) => call('POST', `/claims/${id}/cancel`, 'me');
const button = async (report = 'F') => (await call('GET', `/reports/${report}`, 'me')).body.my_request;

let now = Date.parse('2026-12-16T10:00:00Z');
const later = (ms: number) => {
  now += ms;
};
let clock: { mockRestore: () => void };
const report = (id: string) => tables.reports.push({ id, user_id: 'finder', type: 'found', title: id, status: 'approved', ai_status: 'done', photos: [], event_date: '2026-12-15', created_at: '2026-12-15' });

beforeEach(() => {
  for (const t of Object.values(tables)) t.length = 0;
  told.length = 0;
  clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
  report('F');
});
afterEach(() => clock.mockRestore());

describe('one report', () => {
  it('a second request while the first waits: refused in the language of the app, and nobody is told again', async () => {
    expect((await send()).status).toBe(201);
    const again = await send();
    expect(again.status).toBe(409);
    expect(again.body.error).toContain('في انتظار الرد');
    expect((await send('F', 'me', 'en')).body.error).toContain('waiting for an answer');
    expect(told).toEqual(['finder:claim_new']);
    expect(tables.claims).toHaveLength(1);
    expect(await button()).toEqual({ state: 'pending' });
  });

  it('after a no: one more try a day later, and after the second no none', async () => {
    const first = (await send()).body.id;
    await answer(first, 'reject');
    const soon = await send();
    expect(soon.status).toBe(409);
    expect(soon.body.error).toContain('طلب أخير بعد 24 ساعة');
    expect((await button()).state).toBe('wait');
    later(WAIT_MS - 60_000);
    expect((await send()).body.error).toContain('بعد ساعة.');
    later(120_000);
    expect(await button()).toEqual({ state: 'last' });
    const second = await send();
    expect(second.status).toBe(201);
    await answer(second.body.id, 'reject');
    later(30 * WAIT_MS);
    expect((await send()).body.error).toContain('لم يُقبل طلبك مرتين');
    expect(await button()).toEqual({ state: 'refused' });
    expect(tables.claims).toHaveLength(2);
  });

  it('cancelling and sending again is a try too', async () => {
    await cancel((await send()).body.id);
    expect((await send()).status).toBe(409);
    later(WAIT_MS + 1000);
    await cancel((await send()).body.id);
    later(WAIT_MS + 1000);
    expect((await send()).status).toBe(409);
  });

  it('an accepted request: the chat is the place to go on', async () => {
    await answer((await send()).body.id, 'approve');
    expect((await send()).body.error).toContain('مقبول');
    expect(await button()).toEqual({ state: 'accepted' });
  });

  it('a request that ended because the report was closed does not count against the person', () => {
    const c = (o: object) => ({ report_id: 'F', status: 'rejected', decided_by: null, decision_note: 'Report closed by its owner', created_at: '2026-12-01', updated_at: null, ...o });
    expect(contactState([c({}), c({ status: 'cancelled', decision_note: 'Report closed' }), c({ decision_note: 'Item returned to its owner' })])).toEqual({ state: 'open' });
  });

  it('one person being turned down does not stop somebody else', async () => {
    const mine = (await send()).body.id;
    await answer(mine, 'reject');
    expect((await send('F', 'other')).status).toBe(201);
  });
});

describe('all reports together', () => {
  it('three a day, then tomorrow', async () => {
    for (const id of ['A', 'B', 'C', 'D']) report(id);
    for (const id of ['A', 'B', 'C']) expect((await send(id)).status).toBe(201);
    expect((await send('D')).body.error).toContain('3 طلبات في اليوم');
    later(WAIT_MS + 1000);
    expect((await send('D')).status).toBe(201);
  });

  it('every match card knows where the request stands', async () => {
    tables.reports.push({ id: 'L', user_id: 'me', type: 'lost', title: 'L', status: 'approved', ai_status: 'done', photos: [], event_date: '2026-12-14', created_at: '2026-12-14' });
    report('G');
    for (const f of ['F', 'G']) tables.matches.push({ id: `m${f}`, lost_report_id: 'L', found_report_id: f, score: 80, status: 'suggested' });
    await send('F');
    const { body } = await call('GET', '/reports/L/matches', 'me');
    expect(Object.fromEntries(body.map((m: any) => [m.other_report.id, m.other_report.my_request.state]))).toEqual({ F: 'pending', G: 'open' });
  });
});

describe('the chat', () => {
  it('twenty messages a minute', async () => {
    await answer((await send()).body.id, 'approve');
    const chat = tables.conversations[0].id;
    const say = () => call('POST', `/conversations/${chat}/messages`, 'me', { body: 'مرحبا' });
    for (let i = 0; i < 20; i++) expect((await say()).status).toBe(201);
    const extra = await say();
    expect(extra.status).toBe(429);
    expect(extra.body.error).toContain('انتظر دقيقة');
    // The other person can still answer, and a minute later it goes on.
    expect((await call('POST', `/conversations/${chat}/messages`, 'finder', { body: 'أهلا' })).status).toBe(201);
    later(61_000);
    expect((await say()).status).toBe(201);
  });
});

it('the hours read well in Arabic', () => {
  const at = (h: number) => refusalText({ state: 'wait', until: new Date(now + h * 3_600_000).toISOString() }, 'ar', now)!;
  expect([at(1), at(2), at(5), at(24)].map((s) => s.slice(s.indexOf('بعد'), s.indexOf('.')))).toEqual(['بعد ساعة', 'بعد ساعتين', 'بعد 5 ساعات', 'بعد 24 ساعة']);
});
