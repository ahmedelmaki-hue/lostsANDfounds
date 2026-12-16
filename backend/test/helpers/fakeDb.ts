/** A tiny stand-in for the database: the tables as arrays, and the few query steps the code uses. */
export const tables: Record<string, any[]> = { reports: [], matches: [], claims: [], conversations: [], profiles: [], flags: [] };
export const calls = { n: 0 };
export const removedFiles: string[] = [];

function query(name: string) {
  const tests: ((r: any) => boolean)[] = [];
  let change: any;
  let remove = false;
  let insert: any;
  let counting = false;
  let window: [number, number] = [0, Infinity];
  const run = () => {
    calls.n++;
    const t = (tables[name === 'reports_public' ? 'reports' : name] ??= []);
    if (insert) {
      const row = { id: `new${t.length}`, status: 'suggested', ...insert };
      t.push(row);
      return [row];
    }
    const rows = t.filter((r) => tests.every((f) => f(r)));
    if (change) rows.forEach((r) => Object.assign(r, change));
    if (remove) rows.forEach((r) => t.splice(t.indexOf(r), 1));
    return rows.slice(window[0], window[1] + 1).map((r) => ({ ...r }));
  };
  const q: any = {
    select: (_c?: string, o?: { count?: string }) => ((counting = !!o?.count), q),
    order: () => q,
    limit: () => q,
    range: (a: number, b: number) => ((window = [a, b]), q),
    eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
    neq: (k: string, v: unknown) => (tests.push((r) => r[k] !== v), q),
    in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
    // Only "a.eq.x,b.eq.y", the form used here.
    or: (text: string) => {
      const parts = text.split(',').map((p) => p.split('.eq.'));
      tests.push((r) => parts.some(([k, v]) => r[k] === v));
      return q;
    },
    update: (v: any) => ((change = v), q),
    delete: () => ((remove = true), q),
    insert: (v: any) => ((insert = v), q),
    maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
    single: async () => ({ data: run()[0] ?? null, error: null }),
    then: (ok: any, no: any) => {
      const data = run();
      return Promise.resolve({ data, error: null, count: counting ? data.length : null }).then(ok, no);
    },
  };
  return q;
}

export const supabaseMock = {
  PHOTO_BUCKET: 'photos',
  db: () => ({
    from: query,
    storage: { from: () => ({ remove: async (p: string[]) => void removedFiles.push(...p) }) },
    rpc: async (_f: string, p: any) => {
      calls.n++;
      const src = tables.reports.find((r) => r.id === p.p_report_id);
      const open = tables.reports.filter((r) => r.type !== src.type && r.user_id !== src.user_id && ['approved', 'matched'].includes(r.status));
      return { data: open.slice(0, p.p_limit).map((r) => ({ id: r.id, distance_km: 0.2, day_gap: 0 })), error: null };
    },
  }),
  must: (r: any) => {
    if (r.error) throw new Error(r.error.message);
    return r.data;
  },
  downloadPhoto: async () => null,
  signPhotos: async () => [],
};
