import express from 'express';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabase.js', async () => (await import('./helpers/fakeDb.js')).supabaseMock);
vi.mock('../src/config.js', () => ({ env: () => ({ AUTO_APPROVE_REPORTS: false }) }));
vi.mock('../src/matching/queue.js', () => ({ enqueueAnalysis: () => {}, enqueueMatching: () => {} }));
vi.mock('../src/services/notify.js', () => ({ notify: async () => {} }));
vi.mock('../src/services/duplicates.js', () => ({ findDuplicates: async () => 0, similarOwnReports: async () => [], tellPossibleDuplicatesAfterHandover: async () => {} }));
vi.mock('../src/middleware/auth.js', () => {
  const signedIn = (req: any, _res: any, next: any) => {
    req.user = { id: String(req.headers['x-user']), role: 'user', staff: null, isBlocked: false };
    next();
  };
  return { requireAuth: signedIn, requireAdmin: signedIn, requireManager: signedIn, requireNotBlocked: (_q: any, _s: any, n: any) => n() };
});

const { tables, functions, latency, removedFiles } = await import('./helpers/fakeDb.js');
const { claimsRouter } = await import('../src/routes/claims.js');
const { reportsRouter } = await import('../src/routes/reports.js');
const { errorHandler } = await import('../src/lib/errorHandler.js');
const { errorText, knownMessages } = await import('../src/lib/errorText.js');
const { hashCode, MAX_ATTEMPTS } = await import('../src/services/handover.js');
const { removeUnusedPhotos, UNUSED_FOR_MS } = await import('../src/services/photoCleanup.js');

const app = express();
app.use(express.json(), claimsRouter, reportsRouter, errorHandler);
const server = app.listen(0);
afterAll(() => void server.close());
const call = async (method: string, path: string, user: string, body?: unknown, lang = 'en') => {
  const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-user': user, 'accept-language': lang },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: (await res.json().catch(() => null)) as any };
};

beforeEach(() => {
  for (const t of Object.values(tables)) t.length = 0;
  for (const k of Object.keys(functions)) delete functions[k];
  removedFiles.length = 0;
});

describe('guessing the handover code (S-11)', () => {
  // ann lost L; finn found it and hands it over. ann (receiver) shows the code, finn (giver) types it.
  // A new finder each time: the 20 tries in 10 minutes are counted per person.
  let finn = '';
  let n = 0;
  beforeEach(() => {
    finn = `finn${++n}`;
    tables.reports.push({ id: 'L', user_id: 'ann', type: 'lost', status: 'matched', title: 'محفظة', photos: [] });
    tables.claims.push({ id: 'c', report_id: 'L', requester_id: finn, requester_report_id: null, match_id: null, status: 'approved' });
  });
  const show = () => call('POST', '/claims/c/handover-code', 'ann');
  const type = (code: string, user = finn) => call('POST', '/claims/c/handover', user, { code });
  const wrong = (right: string) => String((Number(right) + 1) % 1_000_000).padStart(6, '0');

  it('many guesses sent at the same moment: one is compared, the rest are refused', async () => {
    const { code } = (await show()).body;
    latency.on = true;
    const answers = await Promise.all(Array.from({ length: 30 }, () => type(wrong(code)))).finally(() => (latency.on = false));
    expect(tables.handover_codes[0].attempts).toBeLessThanOrEqual(MAX_ATTEMPTS);
    expect(answers.filter((a) => a.status === 400).length).toBeLessThanOrEqual(MAX_ATTEMPTS);
    expect(answers.every((a) => [400, 409, 429].includes(a.status))).toBe(true);
    expect(answers.filter((a) => a.status === 429).length).toBe(10); // past 20 tries
  });

  it('five wrong codes: no new code until that one would have run out, so no fresh guesses', async () => {
    const { code } = (await show()).body;
    for (let i = 0; i < MAX_ATTEMPTS; i++) expect((await type(wrong(code))).status).toBe(400);
    expect((await type(code)).status).toBe(409); // even the right one now
    expect((await call('GET', '/claims/c/handover', 'ann')).body).toMatchObject({ code_active: false, locked: true });
    const again = await show();
    expect([again.status, again.body.error]).toEqual([409, 'Too many wrong codes. A new code can be shown in 10 minutes.']);
    // Ten minutes later.
    tables.handover_codes[0].expires_at = new Date(Date.now() - 1000).toISOString();
    expect((await call('GET', '/claims/c/handover', 'ann')).body).toMatchObject({ code_active: false, locked: false });
    const fresh = (await show()).body.code;
    expect((await type(fresh)).body).toEqual({ id: 'c', status: 'returned' });
  });

  it('a new code before the five are used up is still possible, as before', async () => {
    const { code } = (await show()).body;
    await type(wrong(code));
    expect((await show()).status).toBe(200);
  });

  it('the right code still works the first time', async () => {
    const { code } = (await show()).body;
    expect((await type(code)).status).toBe(200);
    expect(tables.claims[0].status).toBe('returned');
  });

  it('one person cannot go on guessing past 20 tries in 10 minutes', async () => {
    tables.handover_codes.push({ claim_id: 'c', code_hash: hashCode('c', '123456'), expires_at: new Date(Date.now() + 600_000).toISOString(), attempts: 0 });
    for (let i = 0; i < 20; i++) {
      tables.handover_codes[0].attempts = 0;
      await type('000000');
    }
    tables.handover_codes[0].attempts = 0;
    expect((await type('123456')).status).toBe(429);
  });
});

describe('messages in Arabic (A-08)', () => {
  /** Every English sentence the server can answer with: the ones in throw statements and validation rules. */
  const sources = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? sources(join(dir, f)) : f.endsWith('.ts') ? [join(dir, f)] : []));
  const thrown = new Set<string>();
  for (const file of sources(join(__dirname, '../src'))) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      if (!/throw|conflict\(|badRequest\(|forbidden\(|notFound\(|unauthorized\(|HttpError\(|message: '|error: '|refine\(/.test(line)) continue;
      for (const [, text] of line.matchAll(/'([A-Za-z][^']{4,})'/g)) if (/^[A-Z][a-z].* /.test(text) || text.includes(' ')) thrown.add(text);
    }
  }
  // Written for people other than the app's users: the AI, the SMS service, the logs.
  const internal = [/^AI output/, /^SMS hook/, /^Invalid signature$/, /^close_report_id/, /^\[/, /^Lost & Found API/];

  it('every message the server sends has Arabic', () => {
    const missing = [...thrown].filter((m) => !internal.some((r) => r.test(m)) && errorText(m, 'ar') === m && /[.!?]$|^[A-Z][a-z]+( [a-z\d-]+)+$/.test(m));
    expect(missing).toEqual([]);
    expect(knownMessages().length).toBeGreaterThan(70);
  });

  it('the app gets Arabic, the dashboard in English gets English, numbers stay', async () => {
    tables.reports.push({ id: 'R', user_id: 'me', type: 'found', status: 'approved', title: 'x', photos: [] });
    expect((await call('POST', '/reports/R/claims', 'me', { message: 'هذا غرضي' }, 'ar')).body.error).toBe('لا يمكنك إرسال طلب على بلاغك');
    expect((await call('POST', '/reports/R/claims', 'me', { message: 'هذا غرضي' }, 'en')).body.error).toBe('You cannot send a request on your own report');
    expect((await call('POST', '/reports/R/claims', 'me', { message: 'هذا غرضي' }, 'en-US,en;q=0.9')).body.error).toBe('You cannot send a request on your own report');
    expect(errorText('Wrong code. 3 tries left.', 'ar')).toBe('رمز خاطئ. متبقٍ 3 محاولات.');
    expect(errorText('Request is already approved', 'ar')).toBe('الطلب مقبول مسبقاً');
  });

  it('a wrong form: the general message in Arabic, without English rules of the validator', async () => {
    const r = await call('POST', '/reports', 'me', { type: 'lost', title: 'x', category: 'wallet', event_date: '2030-01-01' }, 'ar');
    expect(r.body.error).toBe('بعض البيانات غير صحيحة');
    expect(r.body.details.map((d: any) => d.message)).toEqual(['لا يمكن أن يكون التاريخ في المستقبل']);
  });
});

describe('photos nobody uses (A-06)', () => {
  it('removed through the storage, in rounds, and nothing before the database function exists', async () => {
    let asked: any;
    functions.unused_photos = () => {
      asked ??= true;
      return ['u/reports/1.jpg', 'u/search/2.jpg'];
    };
    expect(await removeUnusedPhotos()).toBe(2);
    expect(removedFiles).toEqual(['u/reports/1.jpg', 'u/search/2.jpg']);
    delete functions.unused_photos;
    expect(await removeUnusedPhotos()).toBe(0);
    expect(UNUSED_FOR_MS).toBe(86_400_000);
  });
});
