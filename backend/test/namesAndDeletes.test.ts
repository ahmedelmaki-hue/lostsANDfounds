import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase.js', async () => (await import('./helpers/fakeDb.js')).supabaseMock);
vi.mock('../src/config.js', () => ({ env: () => ({ AUTO_APPROVE_REPORTS: false }) }));
vi.mock('../src/matching/queue.js', () => ({ enqueueAnalysis: () => {}, enqueueMatching: () => {} }));
vi.mock('../src/services/notify.js', () => ({ notify: async () => {} }));
vi.mock('../src/services/duplicates.js', () => ({ findDuplicates: async () => 0, similarOwnReports: async () => [], tellPossibleDuplicatesAfterHandover: async () => {} }));
vi.mock('../src/middleware/auth.js', () => {
  const signedIn = (req: any, _res: any, next: any) => {
    const id = String(req.headers['x-user']);
    req.user = { id, role: id === 'boss' ? 'admin' : 'user', staff: id === 'boss' ? { level: 'manager', username: 'boss', mustChange: false } : null, isBlocked: id === 'blocked' };
    next();
  };
  const notBlocked = (req: any, _res: any, next: any) => next(req.user?.isBlocked ? Object.assign(new Error('Your account has been blocked by an administrator'), { status: 403 }) : undefined);
  return { requireAuth: signedIn, requireAdmin: signedIn, requireManager: signedIn, requireNotBlocked: notBlocked };
});

const { tables, storedFiles } = await import('./helpers/fakeDb.js');
const { meRouter } = await import('../src/routes/me.js');
const { reportsRouter } = await import('../src/routes/reports.js');
const { claimsRouter } = await import('../src/routes/claims.js');
const { errorHandler } = await import('../src/lib/errorHandler.js');
const { displayNameProblem } = await import('../src/lib/privacy.js');

const app = express();
app.use(express.json(), meRouter, reportsRouter, claimsRouter, errorHandler);
const server = app.listen(0);
afterAll(() => void server.close());
const call = async (method: string, path: string, user: string, body?: unknown) => {
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-user': user, 'accept-language': 'ar' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
};

beforeEach(() => {
  for (const t of Object.values(tables)) t.length = 0;
  storedFiles.clear();
  tables.profiles.push({ id: 'ann', display_name: 'آن' }, { id: 'blocked', display_name: 'x' });
  (tables as any).categories = [{ slug: 'wallet' }];
});

describe('names (S-10)', () => {
  it('a name with a phone number, or one that speaks for the service, is refused', () => {
    for (const name of ['علي 0912345678', 'Ali ٠٩١٢٣٤٥٦٧٨', 'الإدارة', 'إدارة المفقودات', 'ادارة التطبيق', 'الإدارةُ', 'مشرف التطبيق', 'الدعم الفني', 'Admin', 'Lost & Found Support', 'LostFound', 'ReFind', 'Re Find Libya', 'ريفايند ليبيا', 'حساب رسمي'])
      expect([name, displayNameProblem(name)]).not.toEqual([name, null]);
    for (const name of ['علي الورفلي', 'سارة', 'Mohamed Salem', 'علي 2', 'أبو بكر', 'إيمان'])
      expect([name, displayNameProblem(name)]).toEqual([name, null]);
  });
  it('the app gets the reason in Arabic, and the name stays as it was', async () => {
    const r = await call('PATCH', '/me', 'ann', { display_name: 'الإدارة' });
    expect([r.status, r.body.error]).toEqual([400, 'هذا الاسم محجوز للخدمة. اكتب اسمك الحقيقي.']);
    expect((await call('PATCH', '/me', 'ann', { display_name: 'علي 0912345678' })).body.error).toBe('لا يمكن أن يحتوي الاسم على رقم هاتف.');
    expect(tables.profiles[0].display_name).toBe('آن');
    expect((await call('PATCH', '/me', 'ann', { display_name: 'علي الورفلي' })).status).toBe(200);
  });
});

describe('numbers in every text others read (S-10)', () => {
  it('brand and colour of a new or edited report', async () => {
    const r = await call('POST', '/reports', 'ann', { type: 'lost', title: 'محفظة', category: 'wallet', event_date: '2026-12-18', brand: 'Gucci 0912345678', color: 'black ٠٩٢١٢٣٤٥٦٧' });
    expect(r.status).toBe(201);
    expect(tables.reports[0]).toMatchObject({ brand: 'Gucci [number hidden]', color: 'black [number hidden]' });
    await call('PATCH', `/reports/${tables.reports[0].id}`, 'ann', { brand: 'call 0912345678' });
    expect(tables.reports[0].brand).toBe('call [number hidden]');
  });
  it('the note of a refused request', async () => {
    tables.reports.push({ id: 'R', user_id: 'ann', type: 'found', status: 'approved', title: 'محفظة', photos: [] });
    tables.claims.push({ id: 'c', report_id: 'R', requester_id: 'ben', status: 'pending' });
    expect((await call('POST', '/claims/c/decision', 'ann', { decision: 'reject', note: 'كلمني على 0912345678' })).status).toBe(200);
    expect(tables.claims[0].decision_note).toBe('كلمني على [number hidden]');
  });
});

describe('deleting a report that was flagged (B-10)', () => {
  beforeEach(() => {
    tables.reports.push({ id: 'R', user_id: 'ann', type: 'found', status: 'approved', title: 'محفظة', photos: [] });
  });
  it('the owner cannot while a flag is open, and the flag stays', async () => {
    tables.flags.push({ id: 'f', report_id: 'R', reporter_id: 'ben', reason: 'احتيال', status: 'open' });
    const r = await call('DELETE', '/reports/R', 'ann');
    expect([r.status, r.body.error]).toEqual([409, 'وصلت للإدارة شكوى على هذا البلاغ وهي تراجعها، فلا يمكن حذفه الآن. يمكنك إغلاقه.']);
    expect([tables.reports.length, tables.flags.length]).toEqual([1, 1]);
    // Closing it is still possible.
    expect((await call('POST', '/reports/R/close', 'ann', {})).status).toBe(200);
  });
  it('once the administrators settled the flag, the owner can', async () => {
    tables.flags.push({ id: 'f', report_id: 'R', reporter_id: 'ben', reason: 'احتيال', status: 'dismissed' });
    expect((await call('DELETE', '/reports/R', 'ann')).status).toBe(204);
  });
  it('a manager can, after looking at it', async () => {
    tables.flags.push({ id: 'f', report_id: 'R', reporter_id: 'ben', reason: 'احتيال', status: 'open' });
    expect((await call('DELETE', '/reports/R', 'boss')).status).toBe(204);
  });
  it('a blocked account deletes nothing', async () => {
    tables.reports.push({ id: 'B', user_id: 'blocked', type: 'found', status: 'rejected', title: 'x', photos: [] });
    expect((await call('DELETE', '/reports/B', 'blocked')).status).toBe(403);
    expect(tables.reports.map((r) => r.id)).toContain('B');
  });
});
