import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase.js', async () => (await import('./helpers/fakeDb.js')).supabaseMock);
vi.mock('@supabase/supabase-js', async () => ({ createClient: (await import('./helpers/fakeDb.js')).signInClient }));
vi.mock('../src/config.js', () => ({ env: () => ({ SUPABASE_URL: 'http://x', SUPABASE_SERVICE_ROLE_KEY: 'k' }) }));
vi.mock('../src/matching/queue.js', () => ({ enqueueAnalysis: () => {}, enqueueMatching: () => {} }));
vi.mock('../src/services/notify.js', () => ({ notify: async () => {} }));
vi.mock('express-rate-limit', () => ({ default: () => (_req: any, _res: any, next: any) => next() }));

const { accounts, endedSessions, tables, tokenOf } = await import('./helpers/fakeDb.js');
const { staffRouter } = await import('../src/routes/staff.js');
const { adminRouter } = await import('../src/routes/admin.js');
const { reportsRouter } = await import('../src/routes/reports.js');
const { HttpError } = await import('../src/lib/errors.js');
const { attachStaff, checkPassword, checkUsername, createStaff, LOCK_MS, setPassword, temporaryPassword } = await import('../src/services/staff.js');

const app = express();
app.use(express.json(), staffRouter, reportsRouter, adminRouter);
app.use((err: any, _req: any, res: any, _next: any) => void res.status(err instanceof HttpError ? err.status : 500).json({ error: err.message }));
const server = app.listen(0);
afterAll(() => void server.close());
const call = async (method: string, path: string, body?: unknown, as?: string, token = as && tokenOf(as)) => {
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: res.status === 204 ? null : ((await res.json()) as any) };
};
const login = (username: string, password: string) => call('POST', '/staff/login', { username, password });

let n = 0;
let boss = '';
let bossName = '';
const PASSWORD = 'Sun-flower-22';
/** A fresh name each time: wrong passwords are remembered between tests. */
const newManager = async () => {
  bossName = `boss${++n}`;
  boss = await createStaff({ username: bossName, displayName: 'مدير', level: 'manager', password: PASSWORD, mustChange: false, createdBy: null });
};
const addModerator = async () => {
  const username = `mod${++n}`;
  const { body } = await call('POST', '/admin/staff', { username, display_name: 'مشرف' }, boss);
  return body as { id: string; username: string; password: string };
};
const NEXT = 'River-stone-41';
/** A moderator who already chose a password. */
const readyModerator = async () => {
  const m = await addModerator();
  await call('POST', '/staff/password', { current: m.password, next: NEXT }, m.id);
  return m;
};

beforeEach(async () => {
  for (const t of Object.values(tables)) t.length = 0;
  accounts.length = 0;
  endedSessions.length = 0;
  await newManager();
});

describe('signing in', () => {
  it('username and password, in any letter case', async () => {
    expect((await login(` ${bossName.toUpperCase()} `, PASSWORD)).body).toEqual({ access_token: tokenOf(boss), refresh_token: 'r' });
  });

  it('a wrong password and an unknown username get the same answer', async () => {
    const wrong = await login(bossName, 'nope');
    const unknown = await login(`ghost${++n}`, 'nope');
    expect(wrong.status).toBe(401);
    expect(unknown).toEqual(wrong);
  });

  it('five wrong passwords: 15 minutes wait, even with the right one, and the same for an unknown name', async () => {
    const ghost = `ghost${++n}`;
    for (let i = 0; i < 5; i++) {
      expect((await login(bossName, 'nope')).status).toBe(401);
      expect((await login(ghost, 'nope')).status).toBe(401);
    }
    expect((await login(bossName, PASSWORD)).status).toBe(429);
    expect((await login(ghost, 'nope')).status).toBe(429);
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + LOCK_MS + 1000);
    expect((await login(bossName, PASSWORD)).status).toBe(200);
    clock.mockRestore();
  });

  it('many tries at the same moment do not slip through', async () => {
    const all = await Promise.all(Array.from({ length: 20 }, () => login(bossName, 'nope')));
    expect(all.filter((r) => r.status === 401).length).toBeLessThanOrEqual(5);
  });

  it('a stopped account cannot sign in', async () => {
    const m = await readyModerator();
    await call('PATCH', `/admin/users/${m.id}`, { is_blocked: true }, boss);
    expect((await login(m.username, NEXT)).status).toBe(403);
    expect((await call('GET', '/admin/reports/counts', undefined, m.id)).status).toBe(403);
  });

  it('an old e-mail account: the e-mail stops working after the first username sign-in', async () => {
    accounts.push({ id: 'old', email: 'someone@mail.test', password: PASSWORD });
    tables.profiles.push({ id: 'old', role: 'admin', is_blocked: false });
    const name = `old${++n}`;
    await attachStaff('old', name, 'manager');
    expect((await login(name, PASSWORD)).status).toBe(200);
    expect(accounts.find((a) => a.id === 'old')!.email).toMatch(/@staff\.lostfound\.invalid$/);
    expect((await login(name, PASSWORD)).status).toBe(200);
  });
});

describe('a moderator', () => {
  it('can do nothing until the temporary password is changed', async () => {
    const m = await addModerator();
    expect((await login(m.username, m.password)).status).toBe(200);
    expect((await call('GET', '/admin/reports/counts', undefined, m.id)).body.error).toContain('temporary password');
    expect((await call('POST', '/staff/password', { current: 'wrong', next: NEXT }, m.id)).status).toBe(400);
    expect((await call('POST', '/staff/password', { current: m.password, next: m.password }, m.id)).status).toBe(400);
    const before = tokenOf(m.id);
    const changed = await call('POST', '/staff/password', { current: m.password, next: NEXT }, m.id);
    expect(changed.status).toBe(200);
    // The person goes on with the session in the answer; the one before, here and on other devices, is over.
    expect((await call('GET', '/admin/reports/counts', undefined, undefined, changed.body.access_token)).status).toBe(200);
    expect((await call('GET', '/admin/reports/counts', undefined, undefined, before)).status).toBe(401);
    expect((await login(m.username, NEXT)).status).toBe(200);
  });

  it('reviews reports, and nothing that is for the manager', async () => {
    const m = await readyModerator();
    tables.profiles.push({ id: 'u1', role: 'user', is_blocked: false });
    tables.reports.push({ id: 'R', user_id: 'u1', type: 'found', title: 'R', status: 'pending', ai_status: 'done', photos: [] });
    tables.user_reports.push({ id: 'ur', reported_id: 'u1', status: 'open' });
    expect((await call('POST', '/admin/reports/R/review', { decision: 'approve' }, m.id)).status).toBe(200);
    for (const [method, path, body] of [
      ['DELETE', '/reports/R'],
      ['GET', '/admin/users'],
      ['PATCH', '/admin/users/u1', { is_blocked: true }],
      ['PATCH', `/admin/users/${m.id}`, { role: 'user' }],
      ['POST', '/admin/user-reports/ur', { action: 'block' }],
      ['POST', '/admin/staff', { username: 'friend', display_name: 'صديق' }],
      ['POST', `/admin/staff/${boss}/password`],
      ['DELETE', `/admin/staff/${boss}`],
    ] as const) {
      expect((await call(method, path, body, m.id)).status, `${method} ${path}`).toBe(403);
    }
    expect((await call('POST', '/admin/user-reports/ur', { action: 'dismiss' }, m.id)).status).toBe(200);
    expect(tables.reports).toHaveLength(1);
    expect(tables.profiles.find((p) => p.id === 'u1').is_blocked).toBe(false);
  });
});

describe('a manager', () => {
  it('gives a new password: the old one stops and every device is signed out', async () => {
    const m = await readyModerator();
    const { body } = await call('POST', `/admin/staff/${m.id}/password`, undefined, boss);
    expect((await login(m.username, NEXT)).status).toBe(401);
    expect((await login(m.username, body.password)).status).toBe(200);
    expect(endedSessions).toContain(`all of ${m.id}`);
    expect((await call('GET', '/admin/reports/counts', undefined, m.id)).status).toBe(403); // must change it
  });

  it('a new password also ends the 15 minutes wait', async () => {
    const m = await readyModerator();
    for (let i = 0; i < 6; i++) await login(m.username, 'nope');
    const { body } = await call('POST', `/admin/staff/${m.id}/password`, undefined, boss);
    expect((await login(m.username, body.password)).status).toBe(200);
  });

  it('removes a moderator for good', async () => {
    const m = await readyModerator();
    expect((await call('DELETE', `/admin/staff/${m.id}`, undefined, boss)).status).toBe(204);
    expect(accounts.some((a) => a.id === m.id)).toBe(false);
    expect((await login(m.username, NEXT)).status).toBe(401);
  });

  it('managers are out of reach of the dashboard, and nobody becomes staff without a username', async () => {
    const first = boss;
    await newManager();
    tables.profiles.push({ id: 'u1', role: 'user', is_blocked: false });
    expect((await call('DELETE', `/admin/staff/${first}`, undefined, boss)).status).toBe(409);
    expect((await call('PATCH', `/admin/users/${first}`, { is_blocked: true }, boss)).status).toBe(409);
    expect((await call('PATCH', '/admin/users/u1', { role: 'admin' }, boss)).status).toBe(500); // refused by the input check
    expect(tables.profiles.find((p) => p.id === 'u1').role).toBe('user');
    // Nor a new password: whoever asks for it sees it, and could sign in as the other manager.
    const before = accounts.find((a) => a.id === first)!.password;
    expect((await call('POST', `/admin/staff/${first}/password`, undefined, boss)).status).toBe(409);
    expect(accounts.find((a) => a.id === first)!.password).toBe(before);
    expect(endedSessions).not.toContain(`all of ${first}`);
  });

  it('a username is taken once', async () => {
    const before = accounts.length;
    expect((await call('POST', '/admin/staff', { username: bossName.toUpperCase(), display_name: 'آخر' }, boss)).status).toBe(409);
    expect(accounts).toHaveLength(before);
  });
});

describe('who counts as staff', () => {
  it('an administrator without a username has no rights', async () => {
    accounts.push({ id: 'ghost', email: 'g@x.test', password: 'x' });
    tables.profiles.push({ id: 'ghost', role: 'admin', is_blocked: false });
    expect((await call('GET', '/admin/reports/counts', undefined, 'ghost')).status).toBe(403);
  });
  it('an app user has none', async () => {
    accounts.push({ id: 'app', email: 'a@x.test', password: 'x' });
    tables.profiles.push({ id: 'app', role: 'user', is_blocked: false });
    expect((await call('GET', '/admin/reports/counts', undefined, 'app')).status).toBe(403);
    expect((await call('POST', '/staff/password', { current: 'x', next: NEXT }, 'app')).status).toBe(403);
  });
});

describe('an account needs a confirmed phone number', () => {
  const account = (id: string, phone_confirmed_at?: string) => {
    accounts.push({ id, email: `${id}@mail.test`, password: 'x', phone_confirmed_at });
    tables.profiles.push({ id, role: 'user', is_blocked: false });
    return call('GET', '/reports', undefined, id);
  };

  it('signed up with an e-mail: refused everywhere, in the language of the app', async () => {
    const r = await account('mail');
    expect(r.status).toBe(403);
    expect(r.body.error).toContain('رقم هاتف مؤكد');
    expect((await call('POST', '/reports', { type: 'lost', title: 'محفظة', category: 'wallet', event_date: '2026-12-15' }, 'mail')).status).toBe(403);
    expect((await call('GET', '/reports/mine', undefined, 'mail')).status).toBe(403);
    expect(tables.reports).toEqual([]);
  });
  it('signed in with a phone: as before', async () => {
    expect((await account('phone', '2026-12-01T10:00:00Z')).status).toBe(200);
  });
  it('staff has no phone and is let in, until the account is stopped', async () => {
    const m = await readyModerator();
    expect((await call('GET', '/reports', undefined, m.id)).status).toBe(200);
    await call('PATCH', `/admin/users/${m.id}`, { is_blocked: true }, boss);
    expect((await call('GET', '/reports', undefined, m.id)).status).toBe(403);
  });
});

describe('names and passwords', () => {
  it('usernames', () => {
    expect(checkUsername(' Ahmed.Ali ')).toBe('ahmed.ali');
    for (const bad of ['ab', '1ahmed', 'أحمد', 'a b c', 'a'.repeat(31), '']) expect(() => checkUsername(bad), bad).toThrow();
  });
  it('passwords', () => {
    for (const bad of ['short', '12345678', 'aaaaaaaa', 'password1', 'my-ahmed-99', 'x'.repeat(73)]) expect(() => checkPassword(bad, 'ahmed'), bad).toThrow();
    checkPassword(PASSWORD, 'ahmed');
  });
  it('temporary passwords are readable and never repeat', () => {
    const all = new Set(Array.from({ length: 500 }, temporaryPassword));
    expect(all.size).toBe(500);
    for (const p of all) expect(p).toMatch(/^[a-hjkmnp-z2-9]{4}(-[a-hjkmnp-z2-9]{4}){2}$/);
  });
  it('the script sets a password that need not be changed', async () => {
    await setPassword(boss, NEXT, false);
    expect((await login(bossName, NEXT)).status).toBe(200);
    expect((await call('GET', '/admin/reports/counts', undefined, boss)).status).toBe(200);
  });
});
