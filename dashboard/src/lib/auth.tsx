import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { api, supabase } from './api';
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
  /** Read the account again, e.g. after the password was changed. */
  refresh: () => Promise<void>;
}

const Ctx = createContext<AuthState>({
  session: null,
  me: null,
  loading: true,
  isManager: false,
  signIn: async () => {},
  signOut: async () => {},
  refresh: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  /** The account on screen. */
  const shown = useRef<string | null>(null);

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
    const tokens = await api<{ access_token: string; refresh_token: string }>('/staff/login', { method: 'POST', body: { username, password } });
    const { error } = await supabase.auth.setSession(tokens);
    if (error) throw new Error(translate('Sign-in is temporarily unavailable. Try again in a minute.'));
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut({ scope: 'local' });
  }, []);

  return <Ctx.Provider value={{ session, me, loading, isManager: me?.staff?.level === 'manager', signIn, signOut, refresh }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
