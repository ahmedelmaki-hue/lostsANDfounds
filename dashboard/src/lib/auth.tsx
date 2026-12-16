import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { api, SESSION_REFUSED, supabase } from './api';
import { translate } from './i18n';

export type StaffLevel = 'manager' | 'moderator';

interface Me {
  id: string;
  display_name: string | null;
  role: 'user' | 'admin';
  /** Rights in the dashboard; null when the account has none. */
  staff: { level: StaffLevel; username: string | null; must_change_password: boolean; last_sign_in_at: string | null } | null;
}

interface AuthState {
  session: Session | null;
  me: Me | null;
  loading: boolean;
  isManager: boolean;
  signIn: (username: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Changes the own password and goes on with the new session. */
  changePassword: (current: string, next: string) => Promise<void>;
}

const Ctx = createContext<AuthState>({
  session: null,
  me: null,
  loading: true,
  isManager: false,
  signIn: async () => {},
  signOut: async () => {},
  changePassword: async () => {},
});

interface Tokens {
  access_token: string;
  refresh_token: string;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  /** The account on screen. */
  const shown = useRef<string | null>(null);
  /** When the session was last renewed because the server refused it. */
  const renewed = useRef(0);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (!data.session) setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const refresh = useCallback(async () => {
    try {
      const m = await api<Me>('/me');
      shown.current = m.id;
      setMe(m);
    } catch {
      // Renewing the token on a bad connection must not throw the person out of the page.
      if (!shown.current) setMe(null);
    }
  }, []);

  const token = session?.access_token;
  const userId = session?.user.id;
  useEffect(() => {
    if (!token) {
      shown.current = null;
      setMe(null);
      return;
    }
    // The waiting screen is for a new sign-in only: the token is renewed every hour in the background.
    if (shown.current !== userId) {
      shown.current = null;
      setLoading(true);
    }
    void refresh().finally(() => setLoading(false));
  }, [token, userId, refresh]);

  const signIn = useCallback(async (username: string, password: string) => {
    const tokens = await api<Tokens>('/staff/login', { method: 'POST', body: { username, password } });
    const { error } = await supabase.auth.setSession(tokens);
    if (error) throw new Error(translate('Sign-in is temporarily unavailable. Try again in a minute.'));
  }, []);

  const changePassword = useCallback(async (current: string, next: string) => {
    // The server ends the old session with the old password and answers with a new one. A page that
    // asks for something in between is refused; that must not count as being signed out.
    renewed.current = Date.now();
    const tokens = await api<Tokens>('/staff/password', { method: 'POST', body: { current, next } });
    const { error } = await supabase.auth.setSession(tokens);
    // The password is changed either way: without the new session, the sign-in page is the way on.
    if (error) await supabase.auth.signOut({ scope: 'local' });
  }, []);

  // The server refused the session. Try to renew it, and when that is refused too it is really over:
  // back to the sign-in page. Not more than once a minute, so that a server in trouble is left alone.
  useEffect(() => {
    const onRefused = () => {
      if (Date.now() - renewed.current < 60_000) return;
      renewed.current = Date.now();
      void supabase.auth.refreshSession().then(({ error }) => {
        // No status or 5xx: the connection or the service, not the session.
        if (error?.status && error.status < 500 && error.status !== 429) void supabase.auth.signOut({ scope: 'local' });
      });
    };
    window.addEventListener(SESSION_REFUSED, onRefused);
    return () => window.removeEventListener(SESSION_REFUSED, onRefused);
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut({ scope: 'local' });
  }, []);

  return <Ctx.Provider value={{ session, me, loading, isManager: me?.staff?.level === 'manager', signIn, signOut, changePassword }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
