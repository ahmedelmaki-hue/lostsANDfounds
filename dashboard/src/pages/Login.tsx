import { useState, type FormEvent } from 'react';
import { ArrowRight, KeyRound, Loader2, ShieldCheck, UserRound } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useLang } from '../lib/i18n';
import { FormError, PasswordInput } from '../components/password';
import { BrandMark, LangPill } from '../components/shell';

/** Staff sign in with a username + password: managers are added with a script, moderators by a manager. */
export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { signIn } = useAuth();
  const { t } = useLang();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(username, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col p-4 sm:p-6">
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
            <p className="mt-1 text-sm text-slate-600">{t('Staff sign in')}</p>
          </div>

          <FormError>{error}</FormError>

          <div className="space-y-4">
            <label className="block">
              <span className="label">{t('Username')}</span>
              <div className="relative">
                <UserRound size={17} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
                <input
                  className="input min-h-12 pe-10 ps-10"
                  dir="ltr"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </div>
            </label>
            <PasswordInput label={t('Password')} value={password} onChange={setPassword} autoComplete="current-password" />
          </div>

          <button className="btn-primary btn-lg mt-6 min-h-12 w-full" disabled={busy}>
            {busy && <Loader2 size={17} className="animate-spin" aria-hidden />}
            {t(busy ? 'Signing in…' : 'Sign in')}
            {!busy && <ArrowRight size={17} className="rtl:-scale-x-100" aria-hidden />}
          </button>

          <p className="mt-5 flex items-center gap-2 glass-well rounded-2xl px-3.5 py-3 text-xs text-slate-600">
            <KeyRound size={14} className="shrink-0 text-brand-500" aria-hidden />
            {t('Forgot your password? Ask the manager for a new one.')}
          </p>
        </form>
      </main>

      <footer className="text-center text-xs text-slate-500">
        © {new Date().getFullYear()} · {t('Lost & Found Libya')}
      </footer>
    </div>
  );
}
