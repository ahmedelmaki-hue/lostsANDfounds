import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { api, supabase } from './api';

interface Me {
  id: string;
  display_name: string | null;
  role: 'user' | 'admin';
}

interface AuthState {
  session: Session | null;
  me: Me | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState>({ session: null, me: null, loading: true, signOut: async () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) {
      setMe(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    api<Me>('/me')
      .then(setMe)
      .catch(() => setMe(null))
      .finally(() => setLoading(false));
  }, [session?.access_token]);

  return (
    <Ctx.Provider value={{ session, me, loading, signOut: async () => void (await supabase.auth.signOut()) }}>{children}</Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
