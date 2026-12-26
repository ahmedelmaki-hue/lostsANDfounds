import { describe, expect, it } from 'vitest';
import { scrub, scrubPath } from '../src/lib/scrub.js';
import { onlyTheError } from '../src/lib/sentry.js';

describe('error reports carry nothing of a person', () => {
  it.each([
    ['duplicate key value violates unique constraint "phones" Key (phone)=(+218912345678) already exists', ['218912345678']],
    ['SMS to +218 91-234 5678 failed', ['234', '5678']],
    ['رقم ٠٩١٢٣٤٥٦٧٨ غير صحيح', ['٠٩١٢٣', 'غير']],
    ['no user ahmed.ali@example.com', ['ahmed', 'example.com']],
    ['bad point 32.887209, 13.191338', ['32.88', '13.19']],
    ['title محفظة أحمد السوداء is too long', ['محفظة', 'أحمد']],
    ['Failed to parse structured output: {"summary_en":"Wallet of Ahmed Ali"}', ['Ahmed']],
    ['fetch https://x.supabase.co/rest/v1/profiles?phone=eq.0912 failed', ['0912']],
    ['token eyJhbGciOi.eyJzdWIi.abc and sb_secret_abcdefghij', ['eyJ', 'abcdefghij']],
  ])('%s', (text, hidden) => hidden.forEach((h) => expect(scrub(text)).not.toContain(h)));

  it('keeps what explains the error', () => {
    expect(scrub("Cannot read properties of undefined (reading 'id')")).toBe("Cannot read properties of undefined (reading 'id')");
    expect(scrub('429 {"type":"error","error":{"type":"rate_limit_error","message":"x"}}')).toBe('429 {rate_limit_error}');
    expect(scrubPath('http://localhost:4000/reports/3f2b8c1e-1111-4222-8333-944455556666?phone=09123')).toBe('/reports/[id]');
  });

  it('drops every field that is not on the list', () => {
    const secret = 'ahmed';
    const sent = onlyTheError({
      type: undefined,
      user: { email: secret, ip_address: secret },
      extra: { arguments: ['[sms-hook] delivery failed:', secret] },
      breadcrumbs: [{ message: secret }],
      server_name: secret,
      request: { method: 'POST', url: 'http://x/search/smart?q=ahmed', data: secret, headers: { cookie: secret }, cookies: { a: secret }, query_string: secret },
      contexts: { device: { name: secret }, runtime: { name: 'node' } },
      exception: { values: [{ type: 'Error', value: 'boom', stacktrace: { frames: [{ filename: 'a.ts', lineno: 3, vars: { name: secret } }] } }] },
    });
    expect(JSON.stringify(sent)).not.toContain(secret);
    expect(sent).toMatchObject({ tags: { part: 'sms-hook' }, request: { method: 'POST', url: '/search/smart' }, exception: { values: [{ type: 'Error', value: 'boom', stacktrace: { frames: [{ filename: 'a.ts', lineno: 3 }] } }] } });
  });
});
