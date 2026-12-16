import { useState } from 'react';
import { Check, KeyRound, Languages, LogOut, Minus, UserRound } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { fmtDateTime } from '../lib/hooks';
import { useLang, valueLabel } from '../lib/i18n';
import { Modal } from './Modal';
import { ChangePasswordForm } from './password';
import { popover, useDismiss } from './popover';

/** What the two kinds of staff may do; the server decides (middleware/auth.ts). True = managers only. */
const RIGHTS: [label: string, managerOnly: boolean][] = [
  ['Accept and reject reports', false],
  ['Handle flagged content and duplicates', false],
  ['See matches, contact requests and the map', false],
  ['Delete reports for good', true],
  ['Block accounts', true],
  ['Manage app users and staff', true],
];

/** Who is signed in and what they may do, the password, the language and signing out. */
export function AccountMenu() {
  const { t, lang, toggle } = useLang();
  const { me, isManager, signOut, refresh } = useAuth();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState<'closed' | 'form' | 'done'>('closed');
  const wrap = useDismiss(open, () => setOpen(false));
  const staff = me?.staff;
  const name = me?.display_name ?? staff?.username ?? '';
  const item = 'flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-[18px] px-2.5 text-sm';

  return (
    <div ref={wrap} className="relative shrink-0">
      {/* The name needs room the search cannot spare on a phone, so it shows from sm up. */}
      <button
        className="glass-btn flex h-11 w-11 cursor-pointer items-center justify-center gap-2 rounded-full text-sm font-bold text-ink transition hover:bg-white/90 sm:w-auto sm:min-w-40 sm:max-w-56 sm:px-4"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={name ? `${t('Account')}: ${name}` : t('Account')}
      >
        <UserRound size={20} className="shrink-0 text-brand-500" aria-hidden />
        <span className="hidden truncate sm:block" dir="auto">{name || t('Account')}</span>
      </button>
      {open && (
        <div role="menu" className={`${popover} w-[300px] max-w-[calc(100vw-1.5rem)]`}>
          <div className="flex items-start justify-between gap-2 px-2.5 py-2">
            <div className="min-w-0">
              <div className="truncate text-[15px] font-bold text-ink">{name}</div>
              {staff?.username && <div className="truncate text-xs text-slate-500"><bdi dir="ltr">@{staff.username}</bdi></div>}
            </div>
            {staff && <span className="shrink-0 rounded-full bg-brand-500 px-2.5 py-0.5 text-xs font-semibold text-white">{valueLabel(staff.level)}</span>}
          </div>
          <div className="rounded-[18px] bg-slate-500/6 px-3 py-2.5">
            <div className="mb-1.5 text-xs font-semibold text-slate-500">{t('What you may do')}</div>
            <ul className="space-y-1.5 text-[13px]">
              {RIGHTS.map(([label, managerOnly]) => {
                const yes = isManager || !managerOnly;
                return (
                  <li key={label} className={`flex items-center gap-2 ${yes ? 'text-slate-800' : 'text-slate-500'}`}>
                    {yes ? <Check size={14} className="shrink-0 text-found" aria-label={t('Allowed')} /> : <Minus size={14} className="shrink-0" aria-label={t('Managers only')} />}
                    <span className={yes ? '' : 'line-through decoration-slate-300'}>{t(label)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          {staff?.last_sign_in_at && (
            <div className="px-2.5 pt-2 text-xs text-slate-500">
              {t('Last sign-in')}: <span className="tabular-nums">{fmtDateTime(staff.last_sign_in_at)}</span>
            </div>
          )}
          <div className="my-1.5 h-px bg-line" />
          {staff?.username && (
            <button
              role="menuitem"
              className={`${item} text-slate-700 hover:bg-white`}
              onClick={() => {
                setOpen(false);
                setPassword('form');
              }}
            >
              <KeyRound size={16} aria-hidden /> {t('Change password')}
            </button>
          )}
          <div role="group" aria-label={t('Language')} className="flex items-center gap-2.5 py-1 pe-1 ps-2.5 text-sm text-slate-700">
            <Languages size={16} className="shrink-0" aria-hidden />
            <span className="flex-1">{t('Language')}</span>
            <div className="glass-well flex gap-0.5 rounded-full p-1">
              {(
                [
                  ['ar', 'ع', 'العربية'],
                  ['en', 'EN', 'English'],
                ] as const
              ).map(([code, short, full]) => (
                <button
                  key={code}
                  role="menuitemradio"
                  aria-checked={lang === code}
                  aria-label={full}
                  className={`h-9 w-11 cursor-pointer rounded-full text-sm font-bold transition-colors ${lang === code ? 'glass-tint bg-brand-500 text-white' : 'text-slate-700 hover:bg-white/70'}`}
                  onClick={() => lang !== code && toggle()}
                >
                  {short}
                </button>
              ))}
            </div>
          </div>
          <button role="menuitem" className={`${item} text-red-700 hover:bg-red-50`} onClick={signOut}>
            <LogOut size={16} aria-hidden /> {t('Sign out')}
          </button>
        </div>
      )}
      {password !== 'closed' && (
        <Modal key={password} title={t('Change password')} onClose={() => setPassword('closed')}>
          {password === 'done' ? (
            <>
              <p className="text-sm leading-relaxed text-slate-700">{t('Your password was changed. Other devices were signed out.')}</p>
              <button type="button" data-autofocus className="btn-primary btn-lg mt-6 min-h-12 w-full" onClick={() => setPassword('closed')}>
                {t('Done')}
              </button>
            </>
          ) : (
            <ChangePasswordForm
              username={staff?.username ?? ''}
              cancelLabel={t('Cancel')}
              onCancel={() => setPassword('closed')}
              onDone={() => {
                setPassword('done');
                void refresh();
              }}
            />
          )}
        </Modal>
      )}
    </div>
  );
}
