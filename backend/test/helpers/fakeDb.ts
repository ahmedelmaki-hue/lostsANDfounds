/** A tiny stand-in for the database: the tables as arrays, and the few query steps the code uses. */
export const tables: Record<string, any[]> = { reports: [], matches: [], claims: [], conversations: [], profiles: [], flags: [], staff_accounts: [], user_reports: [] };
/** Supabase Auth: the accounts, and whose sessions were ended. */
export const accounts: { id: string; email: string; password: string; sessions?: number }[] = [];
/** The token of the account's live session; a new password makes the older ones invalid. */
export const tokenOf = (id: string) => `token-${id}-${accounts.find((a) => a.id === id)?.sessions ?? 0}`;
export const endedSessions: string[] = [];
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
    upsert: (v: any) => {
      const t = (tables[name] ??= []);
      const row = t.find((r) => r.id === v.id);
      if (row) Object.assign(row, v);
      else t.push({ ...v });
      tests.push((r) => r.id === v.id);
      return q;
    },
    maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
    single: async () => ({ data: run()[0] ?? null, error: null }),
    then: (ok: any, no: any) => {
      const data = run();
      return Promise.resolve({ data, error: null, count: counting ? data.length : null }).then(ok, no);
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
    storage: { from: () => ({ remove: async (p: string[]) => void removedFiles.push(...p) }) },
    auth: {
      getUser: async (token: string) => {
        const a = accounts.find((x) => tokenOf(x.id) === token);
        return { data: { user: a ? { id: a.id, last_sign_in_at: '2026-12-16T10:00:00Z' } : null }, error: a ? null : { message: 'bad token' } };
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
};
