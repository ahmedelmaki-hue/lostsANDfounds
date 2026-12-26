/**
 * What an error may say outside the server. A message can quote what a person wrote or the row that
 * failed ("Key (phone)=(+218…) already exists"), so everything that can belong to a person is taken out.
 * The dashboard and the app have their own copy (dashboard/src/lib/scrub.ts, mobile/lib/core/monitoring.dart).
 */
export function scrub(text: string): string {
  return (
    text
      // Bodies of answers, the AI's included. The type of an API error is kept.
      .replace(/\{[\s\S]*/, (body) => {
        const type = [...body.matchAll(/"type"\s*:\s*"([a-z_]{3,40})"/g)].map((m) => m[1]).find((t) => t !== 'error');
        return type ? `{${type}}` : '{…}';
      })
      .replace(/=\([^)]*\)/g, '=(…)')
      .replace(/\b(https?:\/\/[^\s?#]+)[?#]\S*/g, '$1')
      .replace(/\beyJ[\w-]+(?:\.[\w-]+)*|\b(?:sk|sb|sntr)[a-z]*[-_][\w-]{8,}/g, '[secret]')
      .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]')
      .replace(/\b[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/gi, '[id]')
      .replace(/-?\b\d{1,3}\.\d{4,}\b/g, '[place]')
      .replace(/\+?[\d٠-٩](?:[\s()-]?[\d٠-٩]){5,}/g, '[number]')
      // The code writes its own errors in English: Arabic was written by a person.
      .replace(/[\u0600-\u06ff][\u0600-\u06ff\s\d،؛.,:'"-]*/g, '[text]')
      .slice(0, 500)
  );
}

/** A path without its query and without ids: "/reports/[id]". */
export function scrubPath(url: string): string {
  return scrub(url.replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*$/, '') || '/');
}
