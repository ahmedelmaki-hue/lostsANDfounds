import { useState, type FormEvent } from 'react';
import { AlertTriangle, ArrowRight, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck } from 'lucide-react';
import { supabase } from '../lib/api';
import { useLang } from '../lib/i18n';
import { Backdrop, BrandMark, LangPill } from '../components/shell';

/** Administrators sign in with e-mail + password (accounts created by the project owner). */
export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { t } = useLang();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setError(error.message);
    setBusy(false);
  }

  const field = 'input min-h-12 rounded-2xl border-white bg-white/90 ps-10';

  return (
    <div className="relative flex min-h-screen flex-col p-4 sm:p-6">
      <Backdrop />
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <BrandMark />
          <span className="text-base font-bold text-ink">{t('Lost & Found')}</span>
        </div>
        <LangPill />
      </header>

      <main className="flex flex-1 items-center justify-center py-10">
        <form onSubmit={submit} className="glass w-full max-w-[440px] animate-pop-in rounded-[32px] p-7 sm:p-9">
          <div className="mb-7 flex flex-col items-center text-center">
            <div className="mb-5 grid h-16 w-16 place-items-center rounded-[20px] bg-gradient-to-br from-brand-400 to-brand-500 text-white shadow-lg shadow-brand-500/30">
              <ShieldCheck size={30} aria-hidden />
            </div>
            <h1 className="text-[28px] font-bold tracking-tight text-ink">{t('Welcome back')}</h1>
            <p className="mt-1 text-sm text-slate-600">{t('Administrator sign in')}</p>
          </div>

          {error && (
            <div role="alert" className="mb-5 flex animate-fade-in items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700">
              <AlertTriangle size={17} className="mt-0.5 shrink-0" aria-hidden />
              {error}
            </div>
          )}

          <div className="space-y-4">
            <label className="block">
              <span className="label">{t('E-mail')}</span>
              <div className="relative">
                <Mail size={17} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
                <input
                  className={field}
                  dir="ltr"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="username"
                  placeholder="admin@example.com"
                />
              </div>
            </label>
            <label className="block">
              <span className="label">{t('Password')}</span>
              <div className="relative">
                <Lock size={17} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
                <input
                  className={`${field} pe-11`}
                  type={show ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="absolute end-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-ink"
                  onClick={() => setShow((s) => !s)}
                  aria-label={t(show ? 'Hide password' : 'Show password')}
                >
                  {show ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}
                </button>
              </div>
            </label>
          </div>

          <button className="btn-dark btn-lg mt-6 min-h-12 w-full" disabled={busy}>
            {busy && <Loader2 size={17} className="animate-spin" aria-hidden />}
            {t(busy ? 'Signing in…' : 'Sign in')}
            {!busy && <ArrowRight size={17} className="rtl:-scale-x-100" aria-hidden />}
          </button>

          <p className="mt-5 flex items-center gap-2 rounded-2xl bg-white/70 px-3.5 py-3 text-xs text-slate-600">
            <Lock size={14} className="shrink-0 text-brand-500" aria-hidden />
            {t('Access is limited to authorised administrators.')}
          </p>
        </form>
      </main>

      <footer className="text-center text-xs text-slate-500">
        © {new Date().getFullYear()} · {t('Lost & Found Libya')}
      </footer>
    </div>
  );
}
