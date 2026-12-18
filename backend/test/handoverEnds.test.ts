import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase.js', async () => (await import('./helpers/fakeDb.js')).supabaseMock);
vi.mock('../src/config.js', () => ({ env: () => ({}) }));
vi.mock('../src/middleware/auth.js', () => {
  const signedIn = (req: any, _res: any, next: any) => {
    req.user = { id: String(req.headers['x-user']), role: 'user', staff: null, displayName: 'x' };
    next();
  };
  const pass = (_req: any, _res: any, next: any) => next();
  return { requireAuth: signedIn, requireNotBlocked: pass };
});
const told: { to: string; text: string; data: any }[] = [];
vi.mock('../src/services/notify.js', () => ({ notify: async (to: string, n: any) => void told.push({ to, text: n.text('ar').body, data: n.data }) }));

const { tables } = await import('./helpers/fakeDb.js');
const { claimsRouter } = await import('../src/routes/claims.js');
const { conversationsRouter } = await import('../src/routes/conversations.js');
const { contactState } = await import('../src/services/contactLimits.js');
const { HttpError } = await import('../src/lib/errors.js');

const app = express();
app.use(express.json(), claimsRouter, conversationsRouter);
app.use((err: any, _req: any, res: any, _next: any) => void res.status(err instanceof HttpError ? err.status : 500).json({ error: err.message }));
const server = app.listen(0);
afterAll(() => void server.close());
const call = async (method: string, path: string, user: string, body?: unknown) => {
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-user': user },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: (await res.json()) as any };
};

const at = '2026-12-15T10:00:00Z';
const report = (id: string, type: 'lost' | 'found', user_id: string, status = 'matched') =>
  tables.reports.push({ id, type, user_id, title: `عنوان ${id}`, status, photos: [], event_date: '2026-12-15', created_at: at });
const claim = (id: string, report_id: string, requester_id: string, status: string, requester_report_id: string | null = null) => {
  tables.claims.push({ id, report_id, requester_id, requester_report_id, match_id: null, status, decided_by: status === 'approved' ? 'x' : null, decision_note: null, created_at: at, updated_at: at });
  if (status === 'approved') tables.conversations.push({ id: `chat-${id}`, report_id, initiator_id: requester_id, report_owner_id: tables.reports.find((r) => r.id === report_id).user_id });
};
const get = (table: string, id: string) => tables[table].find((r) => r.id === id);
const newCode = (id: string, owner: string) => call('POST', `/claims/${id}/handover-code`, owner);
const confirm = (id: string, finder: string, code: string) => call('POST', `/claims/${id}/handover`, finder, { code });
const handOver = async (id: string, owner: string, finder: string) => confirm(id, finder, (await newCode(id, owner)).body.code);

beforeEach(() => {
  for (const t of Object.values(tables)) t.length = 0;
  told.length = 0;
  // A found watch: the finder accepted two people who say it is theirs, and a third one waits.
  report('F', 'found', 'finder');
  report('L1', 'lost', 'owner');
  report('L2', 'lost', 'second');
  claim('c1', 'F', 'owner', 'approved', 'L1');
  claim('c2', 'F', 'second', 'approved', 'L2');
  claim('c3', 'F', 'third', 'pending');
});

describe('one of two accepted people receives the item', () => {
  it('the other request ends, the person is told, and their own report looks for matches again', async () => {
    expect((await handOver('c1', 'owner', 'finder')).status).toBe(200);
    expect(get('claims', 'c1').status).toBe('returned');
    expect([get('reports', 'F').status, get('reports', 'L1').status]).toEqual(['returned', 'returned']);
    expect(get('claims', 'c2')).toMatchObject({ status: 'cancelled', decision_note: 'Item returned to its owner' });
    expect(get('reports', 'L2').status).toBe('approved');
    const second = told.filter((x) => x.to === 'second');
    expect(second).toHaveLength(1);
    expect(second[0].text).toContain('رجع');
    expect(second[0].data.conversation_id).toBe('chat-c2');
  });

  it('the person still waiting for an answer is told as well', async () => {
    await handOver('c1', 'owner', 'finder');
    expect(get('claims', 'c3')).toMatchObject({ status: 'rejected', decision_note: 'Item returned to its owner' });
    expect(told.filter((x) => x.to === 'third')).toHaveLength(1);
    expect(told.map((x) => x.to).sort()).toEqual(['second', 'third']); // the two who met are not told
  });

  it('no second code, no second handover, no new messages', async () => {
    const { code } = (await newCode('c2', 'second')).body; // made just before the first handover
    await handOver('c1', 'owner', 'finder');
    expect((await newCode('c2', 'second')).status).toBe(409);
    expect((await confirm('c2', 'finder', code)).status).toBe(409);
    expect((await call('POST', '/conversations/chat-c2/messages', 'second', { body: 'مرحبا' })).status).toBe(409);
    expect(tables.claims.filter((c) => c.status === 'returned')).toHaveLength(1);
  });

  it('two codes confirmed at the same moment: only one counts', async () => {
    const a = (await newCode('c1', 'owner')).body.code;
    const b = (await newCode('c2', 'second')).body.code;
    const both = await Promise.all([confirm('c1', 'finder', a), confirm('c2', 'finder', b)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(tables.claims.filter((c) => c.status === 'returned')).toHaveLength(1);
  });

  it('confirming the same code twice is not an error', async () => {
    const { code } = (await newCode('c1', 'owner')).body;
    await confirm('c1', 'finder', code);
    expect((await confirm('c1', 'finder', code)).status).toBe(200);
    expect(told).toHaveLength(2);
  });

  it('it does not count against the person who sent the request', async () => {
    await handOver('c1', 'owner', 'finder');
    expect(contactState(tables.claims.filter((c) => ['c2', 'c3'].includes(c.id)))).toEqual({ state: 'open' });
  });
});

describe("the owner's other requests", () => {
  it('a chat with another finder ends, and that finder keeps a published report', async () => {
    report('F2', 'found', 'finder2');
    claim('c4', 'F2', 'owner', 'approved', 'L1');
    await handOver('c1', 'owner', 'finder');
    expect(get('claims', 'c4').status).toBe('cancelled');
    expect(get('reports', 'F2').status).toBe('approved');
    const text = told.find((x) => x.to === 'finder2')!.text;
    expect(text).toContain('عنوان F2');
    expect(text).toContain('ما زال منشوراً');
  });

  it('a request still waiting on another report is withdrawn', async () => {
    report('F3', 'found', 'finder3', 'approved');
    claim('c5', 'F3', 'owner', 'pending', 'L1');
    await handOver('c1', 'owner', 'finder');
    expect(get('claims', 'c5').status).toBe('cancelled');
  });

  it('a report that has another accepted request stays as it is', async () => {
    report('F4', 'found', 'finder4');
    claim('c6', 'F4', 'second', 'approved', 'L2');
    await handOver('c1', 'owner', 'finder');
    expect(get('reports', 'L2').status).toBe('matched');
    expect(get('claims', 'c6').status).toBe('approved');
  });
});

it('a request on a returned item can no longer be accepted', async () => {
  get('reports', 'F').status = 'returned';
  expect((await call('POST', '/claims/c3/decision', 'finder', { decision: 'approve' })).status).toBe(409);
  expect(get('claims', 'c3').status).toBe('pending');
});
