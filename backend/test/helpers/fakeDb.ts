/** A tiny stand-in for the database: the tables as arrays, and the few query steps the code uses. */
export const tables: Record<string, any[]> = { reports: [], matches: [], claims: [], conversations: [], profiles: [], flags: [], staff_accounts: [], user_reports: [], user_blocks: [], staff_log: [] };
/** Supabase Auth: the accounts, and whose sessions were ended. */
export const accounts: { id: string; email: string; password: string; sessions?: number; phone_confirmed_at?: string }[] = [];
/** The token of the account's live session; a new password makes the older ones invalid. */
export const tokenOf = (id: string) => `token-${id}-${accounts.find((a) => a.id === id)?.sessions ?? 0}`;
export const endedSessions: string[] = [];
export const calls = { n: 0 };
export const removedFiles: string[] = [];
/** Each answer comes after a real pause, as over a network: requests sent together then mix. */
export const latency = { on: false };
/** Tables that answer with an error instead of rows. */
export const broken: Record<string, { code: string; message: string }> = {};
/** Database functions, by name. */
export const functions: Record<string, () => unknown> = {};
/** The photos that were really uploaded. */
export const storedFiles = new Set<string>();

function query(name: string) {
  const tests: ((r: any) => boolean)[] = [];
  let change: any;
  let remove = false;
  let insert: any;
  let counting = false;
  let total = 0;
  let window: [number, number] = [0, Infinity];
  const sorts: [string, number][] = [];
  /** The rows the database keeps unique: one report per person per post, or per account. */
  const duplicate = () => {
    const key = ({ flags: ['report_id', 'reporter_id'], user_reports: ['reported_id', 'reporter_id'], user_blocks: ['blocker_id', 'blocked_id'] } as Record<string, string[]>)[name];
    return !!insert && !!key && (tables[name] ?? []).some((r) => key.every((k) => r[k] === insert[k]));
  };
  const unique = { code: '23505', message: `duplicate key value violates unique constraint on ${name}` };
  const run = () => {
    calls.n++;
    const t = (tables[name === 'reports_public' ? 'reports' : name] ??= []);
    if (insert) {
      const at = new Date(Date.now()).toISOString();
      const row = { id: `new${t.length}`, status: name === 'claims' ? 'pending' : ['flags', 'user_reports'].includes(name) ? 'open' : 'suggested', decided_by: null, decision_note: null, created_at: at, updated_at: at, ...insert };
      t.push(row);
      return [row];
    }
    const rows = t.filter((r) => tests.every((f) => f(r)));
    if (change) rows.forEach((r) => Object.assign(r, { updated_at: new Date(Date.now()).toISOString() }, change));
    if (remove) rows.forEach((r) => t.splice(t.indexOf(r), 1));
    total = rows.length; // of all pages
    rows.sort((a, b) => {
      const by = sorts.find(([k]) => a[k] !== b[k]);
      if (!by) return 0;
      const [k, way] = by;
      return (a[k] === undefined || a[k] < b[k] ? -1 : 1) * way;
    });
    return rows.slice(window[0], window[1] + 1).map((r) => ({ ...r }));
  };
  const q: any = {
    select: (_c?: string, o?: { count?: string }) => ((counting = !!o?.count), q),
    order: (k: string, o?: { ascending?: boolean }) => (sorts.push([k, o?.ascending === false ? -1 : 1]), q),
    limit: (n: number) => ((window = [0, n - 1]), q),
    range: (a: number, b: number) => ((window = [a, b]), q),
    lte: (k: string, v: string) => (tests.push((r) => r[k] <= v), q),
    eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
    gte: (k: string, v: string) => (tests.push((r) => r[k] >= v), q),
    neq: (k: string, v: unknown) => (tests.push((r) => r[k] !== v), q),
    in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
    is: (k: string, v: unknown) => (tests.push((r) => (r[k] ?? null) === v), q),
    contains: (k: string, v: unknown[]) => (tests.push((r) => v.every((x) => (r[k] ?? []).includes(x))), q),
    containedBy: (k: string, v: unknown[]) => (tests.push((r) => (r[k] ?? []).every((x: unknown) => v.includes(x))), q),
    overlaps: (k: string, v: unknown[]) => (tests.push((r) => (r[k] ?? []).some((x: unknown) => v.includes(x))), q),
    // Only "a.eq.x,b.eq.y", the form used here.
    or: (text: string) => {
      const parts = text.split(',').map((p) => p.split('.eq.'));
      tests.push((r) => parts.some(([k, v]) => r[k] === v));
      return q;
    },
    update: (v: any) => ((change = v), q),
    delete: () => ((remove = true), q),
    insert: (v: any) => ((insert = v), q),
    upsert: (v: any) => {
      const t = (tables[name] ??= []);
      const key = v.id === undefined ? 'claim_id' : 'id'; // handover_codes is keyed by its request
      const row = t.find((r) => r[key] === v[key]);
      if (row) Object.assign(row, v);
      else t.push({ ...v });
      tests.push((r) => r[key] === v[key]);
      return q;
    },
    maybeSingle: async () => (latency.on && (await new Promise((r) => setTimeout(r, Math.random() * 5))), broken[name] ? { data: null, error: broken[name] } : { data: run()[0] ?? null, error: null }),
    single: async () => (broken[name] ? { data: null, error: broken[name] } : { data: run()[0] ?? null, error: null }),
    then: (ok: any, no: any) => {
      if (broken[name]) return Promise.resolve({ data: null, error: broken[name], count: null }).then(ok, no);
      if (duplicate()) return Promise.resolve({ data: null, error: unique, count: null }).then(ok, no);
      if (latency.on) return new Promise((r) => setTimeout(r, Math.random() * 5)).then(() => ({ data: run(), error: null, count: counting ? total : null })).then(ok, no);
      const data = run();
      return Promise.resolve({ data, error: null, count: counting ? total : null }).then(ok, no);
    },
  };
  return q;
}

/** What createClient gives: only signing in is used. */
export const signInClient = () => ({
  auth: {
    signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
      const a = accounts.find((x) => x.email === email && x.password === password);
      return a ? { data: { session: { access_token: tokenOf(a.id), refresh_token: 'r' } }, error: null } : { data: { session: null }, error: { status: 400, message: 'Invalid login credentials' } };
    },
    signOut: async () => ({ error: null }),
  },
});

export const supabaseMock = {
  PHOTO_BUCKET: 'photos',
  db: () => ({
    from: query,
    storage: { from: () => ({ remove: async (p: string[]) => (removedFiles.push(...p), { data: p, error: null }) }) },
    auth: {
      getUser: async (token: string) => {
        const a = accounts.find((x) => tokenOf(x.id) === token);
        return { data: { user: a ? { id: a.id, last_sign_in_at: '2026-12-16T10:00:00Z', phone_confirmed_at: a.phone_confirmed_at } : null }, error: a ? null : { message: 'bad token' } };
      },
      admin: {
        getUserById: async (id: string) => ({ data: { user: accounts.find((a) => a.id === id) ?? null } }),
        createUser: async (u: any) => {
          const user = { id: `acc${accounts.length + 1}`, email: u.email, password: u.password };
          accounts.push(user);
          return { data: { user }, error: null };
        },
        updateUserById: async (id: string, u: any) => {
          const { email, password } = u;
          const a = accounts.find((x) => x.id === id)!;
          Object.assign(a, { ...(email && { email }), ...(password && { password }) });
          if (password) a.sessions = (a.sessions ?? 0) + 1; // Supabase signs the account out everywhere, the caller included
          return { error: null };
        },
        deleteUser: async (id: string) => {
          accounts.splice(accounts.findIndex((a) => a.id === id), 1);
          return { error: null };
        },
        signOut: async (token: string, scope: string) => void endedSessions.push(`${scope} of ${token.replace('token-', '')}`),
      },
    },
    rpc: async (f: string, p: any) => {
      calls.n++;
      if (functions[f]) return { data: functions[f](), error: null };
      if (f === 'end_user_sessions') {
        endedSessions.push(`all of ${p.p_user}`);
        return { data: null, error: null };
      }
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
  // A photo has an address once it was uploaded (storedFiles).
  signPhotoList: async (p: string[]) => p.map((x) => (storedFiles.has(x) ? `https://files.test/${x}` : null)),
  photosExist: async (p: string[]) => p.every((x) => storedFiles.has(x)),
};
