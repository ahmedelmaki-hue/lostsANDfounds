import { useState, type FormEvent } from 'react';
import { Check, Copy, Loader2, TriangleAlert, UserRound } from 'lucide-react';
import { api } from '../lib/api';
import { useLang } from '../lib/i18n';
import { Modal } from './Modal';
import { FormError } from './password';

export interface Credentials {
  username: string;
  password: string;
}

/** The username and the temporary password. Closed on purpose only: the password cannot be shown again. */
export function CredentialsDialog({ title, credentials, onClose }: { title: string; credentials: Credentials; onClose: () => void }) {
  const { t } = useLang();
  const [copied, setCopied] = useState<string | null>(null);
  const { username, password } = credentials;
  /** Exactly the value and nothing around it, ready to paste into the sign-in page. */
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(value);
    } catch {
      setCopied(null); // not allowed here: the text can still be selected
    }
  };
  return (
    <Modal title={title} sticky onClose={onClose}>
      <dl className="glass-well space-y-3 rounded-[22px] px-4 py-3.5">
        {(
          [
            [t('Username'), username],
            [t('Temporary password'), password],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="mt-0.5 break-all font-mono text-lg font-semibold tracking-wide text-ink">
                <bdi dir="ltr" className="select-all">{value}</bdi>
              </dd>
            </div>
            <button type="button" className="btn-ghost min-h-11 shrink-0" onClick={() => copy(value)} aria-label={`${t('Copy')}: ${label}`}>
              {copied === value ? <Check size={16} className="text-found" aria-hidden /> : <Copy size={16} aria-hidden />} {t(copied === value ? 'Copied' : 'Copy')}
            </button>
          </div>
        ))}
      </dl>
      <p className="mt-4 flex items-start gap-2 rounded-2xl bg-amber-50 px-3.5 py-3 text-sm leading-relaxed text-amber-900 ring-1 ring-inset ring-amber-200">
        <TriangleAlert size={16} className="mt-1 shrink-0 text-amber-600" aria-hidden />
        {t('This password is shown only once. Give it to the person yourself; they choose their own at the first sign-in.')}
      </p>
      <button type="button" data-autofocus className="btn-primary btn-lg mt-6 min-h-12 w-full" onClick={onClose}>
        {t('I saved it')}
      </button>
    </Modal>
  );
}

/** Adds a moderator; the answer is the temporary password. */
export function AddStaffDialog({ onAdded, onClose }: { onAdded: (c: Credentials) => void; onClose: () => void }) {
  const { t } = useLang();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const clean = username.trim().toLowerCase();
  const usernameOk = /^[a-z][a-z0-9._-]{2,29}$/.test(clean);
  const ready = name.trim().length >= 2 && usernameOk;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      onAdded(await api<Credentials>('/admin/staff', { method: 'POST', body: { display_name: name.trim(), username: clean } }));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <Modal title={t('Add a moderator')} onClose={onClose}>
      <form onSubmit={submit}>
        <FormError>{error}</FormError>
        <div className="space-y-4">
          <label className="block">
            <span className="label">{t('Name')}</span>
            <input className="input min-h-12" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" dir="auto" />
          </label>
          <label className="block">
            <span className="label">{t('Username')}</span>
            <div className="relative">
              <UserRound size={17} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
              <input className="input min-h-12 pe-10 ps-10" dir="ltr" required maxLength={30} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="ahmed" />
            </div>
            <span className={`mt-1.5 block text-xs ${username && !usernameOk ? 'text-red-700' : 'text-slate-500'}`}>{t('3 to 30 English letters or digits, starting with a letter.')}</span>
          </label>
        </div>
        <p className="mt-4 text-sm leading-relaxed text-slate-600">{t('A moderator reviews reports and reported content. Deleting reports, blocking accounts and managing staff stay with the manager.')}</p>
        <button className="btn-primary btn-lg mt-6 min-h-12 w-full" disabled={!ready || busy}>
          {busy && <Loader2 size={17} className="animate-spin" aria-hidden />}
          {t('Add and create a password')}
        </button>
      </form>
    </Modal>
  );
}
