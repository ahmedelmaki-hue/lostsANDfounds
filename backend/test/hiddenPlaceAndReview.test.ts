import express from 'express';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase.js', async () => (await import('./helpers/fakeDb.js')).supabaseMock);
vi.mock('../src/config.js', () => ({ env: () => ({ MATCH_MAX_KM: 25, MATCH_DAYS_BEFORE: 3, MATCH_DAYS_AFTER: 45, AUTO_APPROVE_REPORTS: false }) }));
vi.mock('../src/middleware/auth.js', () => {
  const signedIn = (req: any, _res: any, next: any) => {
    const id = String(req.headers['x-user']);
    req.user = { id, role: id === 'boss' ? 'admin' : 'user', staff: id === 'boss' ? { level: 'manager', username: 'boss', mustChange: false } : null };
    next();
  };
  const pass = (_req: any, _res: any, next: any) => next();
  return { requireAuth: signedIn, requireAdmin: signedIn, requireManager: pass, requireNotBlocked: pass };
});
vi.mock('express-rate-limit', () => ({ default: () => (_req: any, _res: any, next: any) => next() }));
const told: { user: string; text: any }[] = [];
vi.mock('../src/services/notify.js', () => ({ notify: async (user: string, n: any) => void told.push({ user, text: n.text('ar') }) }));
vi.mock('../src/services/duplicates.js', () => ({ findDuplicates: async () => 0, similarOwnReports: async () => [], tellPossibleDuplicatesAfterHandover: async () => {} }));
const queued: [string, boolean][] = [];
vi.mock('../src/matching/queue.js', () => ({ enqueueAnalysis: (id: string, match: boolean) => void queued.push([id, match]), enqueueMatching: () => {} }));
let ai = true;
vi.mock('../src/ai/claude.js', () => ({ aiEnabled: () => ai }));
vi.mock('../src/ai/extract.js', () => ({}));
let understood: any;
vi.mock('../src/ai/smartSearch.js', async (original) => ({
  ...(await original<object>()),
  smartSearchUnderstand: async () => ({ query: understood ?? { item_type: 'watch', category: 'jewelry', colors: ['black'], brand: null }, photoRelevant: null, questions: [] }),
}));

const { tables, storedFiles, removedFiles } = await import('./helpers/fakeDb.js');
const { reportsRouter } = await import('../src/routes/reports.js');
const { searchRouter } = await import('../src/routes/search.js');
const { adminRouter } = await import('../src/routes/admin.js');
const { HttpError } = await import('../src/lib/errors.js');
const { haversineKm } = await import('../src/matching/filterScore.js');
const { weightedScore, reasonsJson } = await import('../src/matching/weightedScore.js');
const { isOwnPhoto } = await import('../src/lib/privacy.js');

const app = express();
app.use(express.json(), reportsRouter, searchRouter, adminRouter);
app.use((err: any, _req: any, res: any, _next: any) => void res.status(err instanceof HttpError ? err.status : 500).json({ error: err.message }));
const server = app.listen(0);
afterAll(() => void server.close());
const call = async (method: string, path: string, user: string, body?: unknown) => {
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, {
    method,
    headers: { 'x-user': user, 'content-type': 'application/json', 'accept-language': 'ar' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
};

const report = (id: string, type: string, user_id: string, o: any = {}) => {
  const r = {
    id, type, user_id, title: `ساعة ${id}`, description: 'وصف', category: 'jewelry', color: 'black', brand: null, status: 'approved', ai_status: 'done', photos: [] as string[], city: 'Tripoli', event_date: '2026-12-15', created_at: '2026-12-15T10:00:00Z',
    ai_attributes: { item_type: 'watch', category: 'jewelry', colors: ['black'], brand: null, distinguishing_marks: [], keywords_en: [], keywords_ar: [] },
    ...o,
  };
  tables.reports.push(r);
  return r;
};

beforeEach(() => {
  for (const t of Object.values(tables)) t.length = 0;
  storedFiles.clear();
  removedFiles.length = 0;
  queued.length = 0;
  told.length = 0;
  ai = true;
});

// Invented points. A and B are about 1.5 km apart in one square; C is in another one.
const A = { lat: 32.8812, lng: 13.1811 };
const B = { lat: 32.8931, lng: 13.1902 };
const C = { lat: 32.8612, lng: 13.2411 };
const points = [[32.9, 13.2], [32.87, 13.15], [32.8812, 13.1811], [32.8813, 13.1811], [32.95, 13.3], [32.85, 13.05]].map(([lat, lng]) => ({ lat, lng }));

describe('the exact place of an item (S-01, S-07)', () => {
  const search = async (from: any) => (await call('POST', '/search/smart', 'seeker', { text: 'ساعة سوداء', ...from })).body;

  for (const withAi of [true, false]) {
    it(`smart search answers the same wherever the item is in its square (${withAi ? 'with' : 'without'} AI)`, async () => {
      ai = withAi;
      const r = report('F', 'found', 'finder');
      for (const from of points) {
        Object.assign(r, A);
        const a = await search(from);
        Object.assign(r, B);
        const b = await search(from);
        expect(a.results).toHaveLength(1);
        expect(b).toEqual(a);
      }
    });
  }

  it('smart search asks what the item is instead of showing whatever has the same colour', async () => {
    ai = true;
    report('F', 'found', 'finder', { category: 'other' });
    understood = { item_type: null, category: null, colors: ['black'], brand: null };
    try {
      const body = { text: 'ضاعلي شي أسود' };
      const first = (await call('POST', '/search/smart', 'seeker', body)).body;
      expect(first.results).toEqual([]);
      expect(first.questions[0].question).toContain('ما هو الغرض؟');
      const answers = [1, 2, 3].map((n) => ({ question: `q${n}`, answer: 'لا أعرف' }));
      expect((await call('POST', '/search/smart', 'seeker', { ...body, answers })).body).toMatchObject({ results: [], questions: [] });
      expect((await call('POST', '/search/smart', 'seeker', { ...body, category: 'jewelry' })).body.questions).toEqual([]);
    } finally {
      understood = undefined;
    }
  });

  it('smart search still tells near from far', async () => {
    const r = report('F', 'found', 'finder', A);
    const near = (await search(A)).results[0];
    Object.assign(r, C);
    const far = (await search(A)).results[0];
    expect(near.factors.distance).toBeGreaterThan(far.factors.distance);
    expect(far.why).toMatch(/على بعد \d+ كم/);
  });

  it('a match shows its owner nothing that moves with the other exact place', async () => {
    const lost = report('L', 'lost', 'owner', { lat: 32.9, lng: 13.2 });
    const found = report('F', 'found', 'finder', A);
    const seen = async () => {
      const km = haversineKm(lost.lat, lost.lng, found.lat, found.lng);
      const ctx = { distanceKm: km, dayGap: 0 };
      const w = weightedScore(lost, found, ctx, { radiusKm: 25, maxDays: 45 });
      tables.matches.length = 0;
      tables.matches.push({ id: 'm', lost_report_id: 'L', found_report_id: 'F', score: w.score, filter_score: w.score, ai_score: null, distance_km: Math.round(km * 100) / 100, day_gap: 0, reasons: reasonsJson(w, ctx), status: 'suggested' });
      return [(await call('GET', '/reports/L/matches', 'owner')).body, (await call('GET', '/reports/F/matches', 'finder')).body];
    };
    const [ownerA, finderA] = await seen();
    Object.assign(found, B);
    const [ownerB] = await seen();
    expect(ownerA).toHaveLength(1);
    expect(ownerB).toEqual(ownerA);
    // And the finder learns as little about the place of the lost report.
    Object.assign(found, A);
    Object.assign(lost, { lat: 32.9051, lng: 13.2133 });
    expect((await seen())[1]).toEqual(finderA);
    // The app still gets what it draws.
    const reasons = JSON.parse(ownerA[0].reasons);
    expect(reasons.v).toBe(2);
    expect(Object.keys(reasons.factors).sort()).toEqual(['brand', 'category', 'colour', 'distance', 'marks', 'time']);
    expect(Number.isInteger(ownerA[0].distance_km)).toBe(true);
    expect(ownerA[0].score).toBeGreaterThan(70);
  });

  it('the sentence of an old match is left out: it may name the distance', async () => {
    report('L', 'lost', 'owner', { lat: 32.9, lng: 13.2 });
    report('F', 'found', 'finder', A);
    tables.matches.push({ id: 'm', lost_report_id: 'L', found_report_id: 'F', score: '81.37', filter_score: '77.12', ai_score: '84.5', distance_km: '2.81', day_gap: 1, reasons: 'Same watch, 2.81 km apart', status: 'suggested' });
    const [m] = (await call('GET', '/reports/L/matches', 'owner')).body;
    expect(m).toMatchObject({ score: 81, filter_score: 81, ai_score: 85, reasons: '' });
    expect(JSON.stringify(m)).not.toContain('2.81');
  });

  it('a match without a place has no distance at all', async () => {
    report('L', 'lost', 'owner');
    report('F', 'found', 'finder', A);
    tables.matches.push({ id: 'm', lost_report_id: 'L', found_report_id: 'F', score: 90, day_gap: 0, reasons: JSON.stringify({ v: 2, factors: { category: 1, colour: 1 }, distance_km: null, day_gap: 0 }), status: 'suggested' });
    const [m] = (await call('GET', '/reports/L/matches', 'owner')).body;
    expect(m.distance_km).toBeNull();
    expect(JSON.parse(m.reasons).factors).toEqual({ category: 1, colour: 1 });
    expect(m.score).toBe(100);
  });
});

describe('editing a report after it was approved (S-02)', () => {
  const edit = (id: string, body: any, user = 'owner') => call('PATCH', `/reports/${id}`, user, body);

  it('new words go back to review and are hidden until then', async () => {
    const r = report('R', 'lost', 'owner');
    expect((await edit('R', { title: 'اشتري من هنا' })).body.status).toBe('pending');
    expect(r).toMatchObject({ title: 'اشتري من هنا', status: 'pending', ai_status: 'pending' });
    expect(queued).toEqual([['R', false]]); // read again by the AI, not matched before the review
    expect((await call('GET', '/reports/R', 'stranger')).status).toBe(404);
    expect((await call('GET', '/reports', 'stranger')).body.items).toEqual([]);
  });
  it('each of the four public fields counts; the same words again do not', async () => {
    for (const body of [{ description: 'x' }, { color: 'red' }, { brand: 'Casio' }, { color: null }]) {
      tables.reports.length = 0;
      const r = report('R', 'lost', 'owner');
      await edit('R', body);
      expect(r.status).toBe('pending');
    }
    tables.reports.length = 0;
    const r = report('R', 'lost', 'owner');
    expect((await edit('R', { title: r.title, description: 'وصف', color: 'black', brand: '' })).status).toBe(200);
    expect(r.status).toBe('approved');
  });
  it('a report waiting for review or rejected keeps its status', async () => {
    for (const status of ['pending', 'rejected']) {
      tables.reports.length = 0;
      const r = report('R', 'lost', 'owner', { status });
      expect((await edit('R', { title: 'عنوان آخر' })).status).toBe(200);
      expect(r).toMatchObject({ title: 'عنوان آخر', status });
    }
  });
  it('a report with a chat, a returned and a closed one cannot be edited', async () => {
    for (const status of ['matched', 'returned', 'closed']) {
      tables.reports.length = 0;
      const r = report('R', 'lost', 'owner', { status });
      expect((await edit('R', { title: 'عنوان آخر' })).status).toBe(409);
      expect(r).toMatchObject({ title: 'ساعة R', status });
    }
  });
  it('closing with the old request still works, but not together with new words', async () => {
    const r = report('R', 'lost', 'owner');
    expect((await edit('R', { status: 'closed', title: 'إعلان' })).status).toBe(409);
    expect(r).toMatchObject({ title: 'ساعة R', status: 'approved' });
    expect((await edit('R', { status: 'closed' })).body.status).toBe('closed');
  });
  it('nobody else can edit it', async () => {
    report('R', 'lost', 'owner');
    expect((await edit('R', { title: 'عنوان آخر' }, 'stranger')).status).toBe(403);
  });
  it('a moderator approves only the words on the screen', async () => {
    const r = report('R', 'lost', 'owner', { status: 'pending' });
    const seen = { title: r.title, description: r.description, color: r.color, brand: r.brand };
    await edit('R', { title: 'إعلان' });
    expect((await call('POST', '/admin/reports/R/review', 'boss', { decision: 'approve', seen })).status).toBe(409);
    expect(r.status).toBe('pending');
    expect((await call('POST', '/admin/reports/R/review', 'boss', { decision: 'approve', seen: { ...seen, title: 'إعلان' } })).status).toBe(200);
    expect(r.status).toBe('approved');
  });
});

describe('photos (S-03)', () => {
  const mine = 'owner/reports/1765800000000.jpg';
  const draft = (photos: string[]) => ({ type: 'lost', title: 'ساعة سوداء', category: 'jewelry', event_date: '2026-12-15', photos });
  beforeEach(() => void (tables.categories = [{ slug: 'jewelry' }]));

  it('a report needs the files it names', async () => {
    const no = await call('POST', '/reports', 'owner', draft([mine]));
    expect([no.status, no.body.error]).toEqual([400, 'A photo was not uploaded. Choose it again.']);
    storedFiles.add(mine);
    expect((await call('POST', '/reports', 'owner', draft([mine]))).status).toBe(201);
    expect((await call('POST', '/reports', 'owner', draft([]))).status).toBe(201);
  });
  it('only plain names in the own folder', () => {
    expect(isOwnPhoto('owner', mine)).toBe(true);
    expect(isOwnPhoto('0b1c-22', '0b1c-22/search/17.jpg')).toBe(true);
    for (const p of ['owner/../other/reports/1.jpg', 'owner/reports/../../other/1.jpg', 'owner//reports/1.jpg', 'owner/./1.jpg', 'owner/%2e%2e/other/1.jpg', 'other/reports/1.jpg', 'owner/reports/1.jpg/..', 'owner/', 'owner2/1.jpg', 'owner/a\\..\\b.jpg', 'owner/1.jpg\n'])
      expect([p, isOwnPhoto('owner', p)]).toEqual([p, false]);
  });
  it('deleting one report leaves the file that another one shows', async () => {
    report('R1', 'lost', 'owner', { photos: [mine, 'owner/reports/2.jpg'] });
    report('R2', 'lost', 'owner', { photos: [mine] });
    expect((await call('DELETE', '/reports/R1', 'owner')).status).toBe(204);
    expect(removedFiles).toEqual(['owner/reports/2.jpg']);
    expect((await call('DELETE', '/reports/R2', 'owner')).status).toBe(204);
    expect(removedFiles).toEqual(['owner/reports/2.jpg', mine]);
  });
});
