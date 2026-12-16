import { useState, type FormEvent } from 'react';
import { AlertTriangle, Check, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useLang } from '../lib/i18n';

export function FormError({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <div role="alert" className="mb-5 flex animate-fade-in items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700">
      <AlertTriangle size={17} className="mt-0.5 shrink-0" aria-hidden />
      {children}
    </div>
  );
}

/** A password box with a button that shows what was typed. */
export function PasswordInput({ label, value, onChange, autoComplete }: { label: string; value: string; onChange: (v: string) => void; autoComplete: 'current-password' | 'new-password' }) {
  const { t } = useLang();
  const [show, setShow] = useState(false);
  return (
    <label className="block">
      <span className="label">{label}</span>
      <div className="relative">
        <Lock size={17} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
        <input className="input min-h-12 pe-11 ps-10" type={show ? 'text' : 'password'} required value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} />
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
  );
}

/** Change the own password. `first` = replacing the temporary one the manager gave. */
export function ChangePasswordForm({ username, first = false, onDone, onCancel, cancelLabel }: { username: string; first?: boolean; onDone?: () => void; onCancel: () => void; cancelLabel: string }) {
  const { t } = useLang();
  const { changePassword } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The server checks the same and a little more (services/staff.ts).
  const rules: [string, boolean][] = [
    [t('At least 8 characters'), next.length >= 8],
    [t('Does not contain your username'), next.length > 0 && !(username && next.toLowerCase().includes(username))],
    [t('Both boxes are the same'), next.length > 0 && next === again],
  ];
  const ready = current.length > 0 && rules.every(([, ok]) => ok);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      await changePassword(current, next);
      onDone?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <FormError>{error}</FormError>
      {/* Lets a password manager save the new password under the right name. */}
      <input type="text" autoComplete="username" value={username} readOnly hidden />
      <div className="space-y-4">
        <PasswordInput label={t(first ? 'The temporary password' : 'Current password')} value={current} onChange={setCurrent} autoComplete="current-password" />
        <PasswordInput label={t('New password')} value={next} onChange={setNext} autoComplete="new-password" />
        <PasswordInput label={t('New password again')} value={again} onChange={setAgain} autoComplete="new-password" />
      </div>
      <ul className="mt-4 space-y-1.5 text-sm">
        {rules.map(([text, ok]) => (
          <li key={text} className={`flex items-center gap-2 ${ok ? 'text-found' : 'text-slate-500'}`}>
            <Check size={15} className={ok ? '' : 'opacity-30'} aria-hidden /> {text}
          </li>
        ))}
      </ul>
      <div className="mt-6 flex gap-2">
        <button className="btn-primary btn-lg min-h-12 flex-1" disabled={!ready || busy}>
          {busy && <Loader2 size={17} className="animate-spin" aria-hidden />}
          {t('Save the new password')}
        </button>
        <button type="button" className="btn-ghost btn-lg min-h-12" onClick={onCancel}>
          {cancelLabel}
        </button>
      </div>
    </form>
  );
}
