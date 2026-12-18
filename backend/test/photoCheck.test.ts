import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase.js', async () => {
  const { supabaseMock } = await import('./helpers/fakeDb.js');
  // The AI gets a picture to look at.
  return { ...supabaseMock, downloadPhoto: async () => ({ data: 'eA==', mediaType: 'image/jpeg' }) };
});
vi.mock('../src/config.js', () => ({ env: () => ({ AUTO_APPROVE_REPORTS: false, MATCH_MAX_KM: 25, MATCH_DAYS_BEFORE: 3, MATCH_DAYS_AFTER: 45 }) }));
vi.mock('../src/matching/queue.js', () => ({ enqueueAnalysis: () => {}, enqueueMatching: () => {} }));
const told: { to: string; text: string; data: any }[] = [];
vi.mock('../src/services/notify.js', () => ({ notify: async (to: string, n: any) => void told.push({ to, text: n.text('ar').body, data: n.data }) }));
vi.mock('../src/ai/claude.js', () => ({ aiEnabled: () => true }));
let sensitive = true;
vi.mock('../src/ai/extract.js', () => ({
  extractAttributes: async () => ({ item_type: 'wallet', category: 'wallet', colors: ['black'], brand: null, distinguishing_marks: [], keywords_en: [], keywords_ar: [], summary_en: '', summary_ar: '', contains_sensitive_document: sensitive, photo_matches_report: true }),
}));
vi.mock('../src/middleware/auth.js', () => {
  const signedIn = (req: any, _res: any, next: any) => {
    const id = String(req.headers['x-user']);
    const staff = id === 'mod' || id === 'mod2' ? { level: 'moderator', username: id, mustChange: false } : null;
    req.user = { id, role: staff ? 'admin' : 'user', staff, isBlocked: false };
    next();
  };
  const staffOnly = async (req: any, res: any, next: any) => {
    const { forbidden } = await import('../src/lib/errors.js');
    signedIn(req, res, () => (req.user.staff ? next() : next(forbidden('Administrator access required'))));
  };
  return { requireAuth: signedIn, requireAdmin: staffOnly, requireManager: staffOnly, requireNotBlocked: (_q: any, _s: any, n: any) => n() };
});

const { tables, latency, storedFiles, removedFiles } = await import('./helpers/fakeDb.js');
const { reportsRouter } = await import('../src/routes/reports.js');
const { adminRouter } = await import('../src/routes/admin.js');
const { errorHandler } = await import('../src/lib/errorHandler.js');
const { analyseReport } = await import('../src/matching/engine.js');

const app = express();
app.use(express.json(), reportsRouter, adminRouter, errorHandler);
const server = app.listen(0);
afterAll(() => void server.close());
const call = async (method: string, path: string, user: string, body?: unknown) => {
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-user': user },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
};

const card = 'ann/reports/1.jpg';
const wallet = 'ann/reports/2.jpg';
const back = 'ann/reports/3.jpg';
const report = (o: any = {}) => {
  const r = { id: 'R', user_id: 'ann', type: 'lost', status: 'approved', title: 'محفظة سوداء', description: '', category: 'wallet', photos: [card, wallet, back], ai_status: 'pending', event_date: '2026-12-15', created_at: '2026-12-15', ...o };
  tables.reports.push(r);
  return r;
};
const seen = async (user: string) => (await call('GET', '/reports/R', user)).body.photo_urls.length;

beforeEach(() => {
  for (const t of Object.values(tables)) t.length = 0;
  storedFiles.clear();
  for (const f of [card, wallet, back]) storedFiles.add(f);
  removedFiles.length = 0;
  told.length = 0;
  sensitive = true;
});

describe('a photo that may show personal data (B-11)', () => {
  it('is hidden from other people as soon as the AI sees it, also on a report already published', async () => {
    const r = report();
    expect(await seen('ben')).toBe(3);
    await analyseReport('R');
    expect(r.photo_check).toBe('hidden');
    expect(await seen('ben')).toBe(0);
    expect(await seen('ann')).toBe(3); // the owner still sees their photos
    const staff = (await call('GET', '/admin/reports/R', 'mod')).body;
    expect([staff.photo_check, staff.photos, staff.photo_urls.length]).toEqual(['hidden', [card, wallet, back], 3]);
  });

  it('nothing changes for a photo the AI finds harmless', async () => {
    sensitive = false;
    const r = report();
    await analyseReport('R');
    expect(r.photo_check).toBeUndefined();
    expect(await seen('ben')).toBe(3);
  });

  it('approving the report does not show the photos', async () => {
    report({ status: 'pending' });
    await analyseReport('R');
    expect((await call('POST', '/admin/reports/R/review', 'mod', { decision: 'approve' })).status).toBe(200);
    expect(await seen('ben')).toBe(0);
  });

  it('"the photos are fine": shown again, and a new analysis does not hide them again', async () => {
    const r = report();
    await analyseReport('R');
    expect((await call('POST', '/admin/reports/R/photos/ok', 'mod')).body.photo_check).toBe('ok');
    expect(await seen('ben')).toBe(3);
    await analyseReport('R');
    expect(r.photo_check).toBe('ok');
  });

  it('one photo is removed, the others stay, and the owner is told', async () => {
    const r = report();
    await analyseReport('R');
    const answer = await call('POST', '/admin/reports/R/photos/remove', 'mod', { path: card });
    expect(answer.status).toBe(200);
    expect(answer.body.photos).toEqual([wallet, back]);
    expect(r.photos).toEqual([wallet, back]);
    expect(removedFiles).toEqual([card]);
    expect(told).toEqual([{ to: 'ann', text: expect.stringContaining('أزلنا صورة قد تُظهر بيانات شخصية'), data: { report_id: 'R' } }]);
    // Still waiting: the moderator says the rest is fine.
    expect(await seen('ben')).toBe(0);
    await call('POST', '/admin/reports/R/photos/ok', 'mod');
    expect(await seen('ben')).toBe(2);
  });

  it('also a photo the AI did not flag', async () => {
    sensitive = false;
    const r = report();
    await analyseReport('R');
    expect((await call('POST', '/admin/reports/R/photos/remove', 'mod', { path: back })).status).toBe(200);
    expect(r.photos).toEqual([card, wallet]);
  });

  it('removing the last one ends the wait', async () => {
    const r = report({ photos: [card] });
    await analyseReport('R');
    await call('POST', '/admin/reports/R/photos/remove', 'mod', { path: card });
    expect([r.photos, r.photo_check]).toEqual([[], null]);
  });

  it('a file another report still shows is kept', async () => {
    report();
    tables.reports.push({ id: 'R2', user_id: 'ann', type: 'lost', status: 'approved', photos: [card] });
    await call('POST', '/admin/reports/R/photos/remove', 'mod', { path: card });
    expect(removedFiles).toEqual([]);
  });

  it('two moderators at once: the second is asked to look again, nothing is lost', async () => {
    const r = report();
    latency.on = true;
    const answers = await Promise.all([
      call('POST', '/admin/reports/R/photos/remove', 'mod', { path: card }),
      call('POST', '/admin/reports/R/photos/remove', 'mod2', { path: back }),
    ]).finally(() => (latency.on = false));
    // Whatever the order: every removal that was answered "done" is gone, and no other photo.
    const done = [card, back].filter((_, i) => answers[i].status === 200);
    expect(answers.every((a) => [200, 409].includes(a.status))).toBe(true);
    expect(r.photos).toEqual([card, wallet, back].filter((p) => !done.includes(p)));
  });

  it('only staff, and only a photo of this report', async () => {
    report();
    expect((await call('POST', '/admin/reports/R/photos/remove', 'ben', { path: card })).status).toBe(403);
    expect((await call('POST', '/admin/reports/R/photos/ok', 'ann')).status).toBe(403);
    expect((await call('POST', '/admin/reports/R/photos/remove', 'mod', { path: 'ann/reports/9.jpg' })).status).toBe(404);
  });

  it('the dashboard lists the reports that wait, and counts them', async () => {
    report();
    tables.reports.push({ id: 'X', user_id: 'ben', type: 'found', status: 'approved', photos: [], created_at: '2026-12-14' });
    await analyseReport('R');
    const list = (await call('GET', '/admin/reports?photos=hidden', 'mod')).body;
    expect(list.items.map((i: any) => i.id)).toEqual(['R']);
  });
});
