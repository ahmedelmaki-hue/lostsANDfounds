import { useState, type FormEvent } from 'react';
import { AlertTriangle, Eye, EyeOff, GitCompareArrows, Loader2, Lock, Mail, ScanSearch, ShieldCheck, Sparkles } from 'lucide-react';
import { supabase } from '../lib/api';
import { LanguageToggle, useLang } from '../lib/i18n';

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

  const points = [
    { icon: Sparkles, text: t('AI analysis and matching for every report') },
    { icon: ShieldCheck, text: t('Ownership verification before any handover') },
    { icon: GitCompareArrows, text: t('Full oversight of claims, flags and users') },
  ];

  return (
    <div className="grid min-h-screen bg-canvas lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <aside className="relative hidden overflow-hidden bg-navy-900 p-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -end-32 -top-32 h-96 w-96 rounded-full bg-brand-500/30 blur-3xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-40 -start-20 h-96 w-96 rounded-full bg-sky-400/10 blur-3xl" aria-hidden />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.05]"
          style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)', backgroundSize: '24px 24px' }}
          aria-hidden
        />
        <div className="relative flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 shadow-lg shadow-brand-500/40 ring-1 ring-white/10">
            <ScanSearch size={22} aria-hidden />
          </div>
          <div className="text-lg font-bold">{t('Lost & Found')}</div>
        </div>
        <div className="relative my-auto max-w-md">
          <h2 className="text-4xl font-bold leading-tight">{t('Reuniting people with what they lost.')}</h2>
          <p className="mt-4 text-base text-slate-400">{t('The control centre for reviewing reports, overseeing AI matches and protecting the community.')}</p>
          <ul className="mt-10 space-y-4">
            {points.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-slate-200">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-brand-400 ring-1 ring-white/10">
                  <Icon size={17} aria-hidden />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative text-xs text-slate-500">© {new Date().getFullYear()} · {t('Lost & Found Libya')}</div>
      </aside>

      {/* Form */}
      <main className="flex flex-col p-4 sm:p-8">
        <div className="flex justify-end">
          <LanguageToggle />
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <form onSubmit={submit} className="w-full max-w-sm animate-pop-in">
            <div className="mb-8">
              <div className="mb-5 grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-lg shadow-brand-500/30 lg:hidden">
                <ScanSearch size={24} aria-hidden />
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-ink">{t('Welcome back')}</h1>
              <p className="mt-1 text-sm text-slate-500">{t('Administrator sign in')}</p>
            </div>

            {error && (
              <div role="alert" className="mb-5 flex animate-fade-in items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700">
                <AlertTriangle size={17} className="mt-0.5 shrink-0" aria-hidden />
                {error}
              </div>
            )}

            <div className="space-y-4">
              <label className="block">
                <span className="label">{t('E-mail')}</span>
                <div className="relative">
                  <Mail size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
                  <input
                    className="input min-h-11 ps-9"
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
                  <Lock size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
                  <input
                    className="input min-h-11 pe-10 ps-9"
                    type={show ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    className="absolute end-1.5 top-1/2 grid h-8 w-8 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    onClick={() => setShow((s) => !s)}
                    aria-label={t(show ? 'Hide password' : 'Show password')}
                  >
                    {show ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
                  </button>
                </div>
              </label>
            </div>

            <button className="btn-primary mt-6 min-h-11 w-full text-[15px]" disabled={busy}>
              {busy && <Loader2 size={17} className="animate-spin" aria-hidden />}
              {t(busy ? 'Signing in…' : 'Sign in')}
            </button>
            <p className="mt-6 text-center text-xs text-slate-400">{t('Access is limited to authorised administrators.')}</p>
          </form>
        </div>
      </main>
    </div>
  );
}
