import { useState } from 'react';
import { Ban, Flag as FlagIcon, Lock, MessagesSquare, ShieldAlert, Trash2, UserX, XCircle } from 'lucide-react';
import { api, type Report } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtPhone, fmtDateTime, useApi } from '../lib/hooks';
import { Avatar, Badge, CardSkeleton, Empty, ErrorBox, PageHeader, Segmented, Thumb } from '../components/ui';
import { useDialog } from '../components/dialog';
import { useLang } from '../lib/i18n';

interface Flag {
  id: string;
  report_id: string;
  reason: string;
  status: string;
  created_at: string;
  report: Report | null;
}

/** A user reported from a chat (migration 0009). Messages only when the reporter attached the chat. */
interface UserReport {
  id: string;
  reason: 'fraud' | 'abuse' | 'false_claim' | 'other';
  details: string | null;
  status: string;
  created_at: string;
  include_chat: boolean;
  reported: { id: string; display_name: string; phone: string | null; is_blocked: boolean; open_reports: number; blocked_by?: number };
  reporter: { id: string; display_name: string };
  messages: { sender: 'reported' | 'reporter'; body: string; created_at: string }[] | null;
}

const REASONS: Record<UserReport['reason'], string> = {
  fraud: 'Fraud or asking for money',
  abuse: 'Abuse or offensive language',
  false_claim: 'Claims an item that is not theirs',
  other: 'Something else',
};

export default function FlagsPage() {
  const [kind, setKind] = useState<'posts' | 'accounts'>('posts');
  const [status, setStatus] = useState('open');
  const { t } = useLang();

  return (
    <>
      <PageHeader title={t('Flagged content')} />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <Segmented
              label={t('Type')}
              value={kind}
              onChange={setKind}
              options={[
                { value: 'posts', label: t('Posts') },
                { value: 'accounts', label: t('Accounts') },
              ]}
            />
            <Segmented
              label={t('Status')}
              value={status}
              onChange={setStatus}
              options={[
                { value: 'open', label: t('Open') },
                { value: 'resolved', label: t('Resolved') },
                { value: 'dismissed', label: t('Dismissed') },
              ]}
            />
      </div>
      {kind === 'posts' ? <PostFlags status={status} /> : <AccountReports status={status} />}
    </>
  );
}

function AccountReports({ status }: { status: string }) {
  const { isManager } = useAuth();
  const { data, error, loading, reload } = useApi<UserReport[]>(`/admin/user-reports?status=${status}`);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const { t } = useLang();
  const dialog = useDialog();

  async function act(id: string, action: 'dismiss' | 'block') {
    setActionError(null);
    setBusyId(id);
    try {
      await api(`/admin/user-reports/${id}`, { method: 'POST', body: { action } });
      await reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <ErrorBox error={error ?? actionError} onRetry={error ? reload : undefined} />
      <div className="space-y-3">
        {loading && !data && <CardSkeleton />}
        {data?.map((r) => (
          <article key={r.id} className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-start">
            <Avatar />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold text-ink">{r.reported.display_name}</h2>
                {r.reported.phone && <span className="text-xs tabular-nums text-slate-500" dir="ltr">{fmtPhone(r.reported.phone)}</span>}
                {r.reported.is_blocked && <Badge value="blocked" />}
                {r.reported.open_reports > 1 && (
                  <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700 ring-1 ring-inset ring-red-200">
                    {t('{n} open reports', { n: r.reported.open_reports })}
                  </span>
                )}
                {!!r.reported.blocked_by && (
                  <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700 ring-1 ring-inset ring-red-200" title={t('People who blocked this account in a chat')}>
                    {t('Blocked by {n}', { n: r.reported.blocked_by })}
                  </span>
                )}
              </div>
              <div className="mt-3 flex items-start gap-2 rounded-2xl bg-red-50 px-3.5 py-2.5 text-sm ring-1 ring-inset ring-red-100">
                <ShieldAlert size={16} className="mt-0.5 shrink-0 text-red-600" aria-hidden />
                <p>
                  <span className="font-semibold text-red-800">{t(REASONS[r.reason])}</span>
                  {r.details && <span className="text-red-900/80"> — {r.details}</span>}
                </p>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                {t('Reported by {name}', { name: r.reporter.display_name })} · <span className="tabular-nums">{fmtDateTime(r.created_at)}</span>
              </p>
              {r.messages ? (
                <details className="mt-3 overflow-hidden rounded-2xl border border-line bg-white/50">
                  <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm font-medium text-slate-700">
                    <MessagesSquare size={15} aria-hidden /> {t('Attached chat ({n} messages)', { n: r.messages.length })}
                  </summary>
                  <div className="max-h-80 space-y-1.5 overflow-y-auto border-t border-line p-3">
                    {r.messages.map((m, i) => (
                      <div key={i} className={`flex ${m.sender === 'reported' ? 'justify-start' : 'justify-end'}`}>
                        <div
                          className={`max-w-[80%] rounded-2xl px-3 py-1.5 text-sm ${
                            m.sender === 'reported' ? 'bg-red-50 text-red-950 ring-1 ring-inset ring-red-100' : 'bg-white text-slate-800 ring-1 ring-inset ring-line'
                          }`}
                        >
                          <div className="text-[11px] font-semibold opacity-70">
                            {m.sender === 'reported' ? r.reported.display_name : r.reporter.display_name}
                          </div>
                          <div className="whitespace-pre-wrap">{m.body}</div>
                          <div className="mt-0.5 text-[11px] tabular-nums opacity-60">{fmtDateTime(m.created_at)}</div>
                        </div>
                      </div>
                    ))}
                    {r.messages.length === 0 && <p className="text-sm text-slate-500">{t('No messages.')}</p>}
                  </div>
                </details>
              ) : (
                <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
                  <Lock size={13} aria-hidden /> {t('The reporter did not attach the chat; it stays private.')}
                </p>
              )}
            </div>
            {r.status === 'open' && (
              <div className="flex gap-2 sm:flex-col">
                <button className="btn-ghost btn-sm" disabled={busyId === r.id} onClick={() => act(r.id, 'dismiss')}>
                  <XCircle size={14} aria-hidden /> {t('Dismiss')}
                </button>
                {!r.reported.is_blocked && (
                  <button
                    className={`btn-danger btn-sm ${isManager ? '' : 'grayscale'}`}
                    disabled={busyId === r.id || !isManager}
                    onClick={async () => {
                      if (await dialog.confirm({ title: t('Block this account?'), message: t('Their reports will be hidden, and their requests and chats will end. The other people are told.'), confirmLabel: t('Block account'), danger: true })) void act(r.id, 'block');
                    }}
                  >
                    <Ban size={14} aria-hidden /> {t('Block account')}
                  </button>
                )}
                {!isManager && !r.reported.is_blocked && <span className="self-center text-center text-xs text-slate-500">{t('Managers only')}</span>}
              </div>
            )}
          </article>
        ))}
        {!loading && data?.length === 0 && (
          <div className="card">
            <Empty icon={UserX} hint={status === 'open' ? t('No account has been reported. All clear.') : undefined}>
              {t('Nothing to review.')}
            </Empty>
          </div>
        )}
      </div>
    </>
  );
}

function PostFlags({ status }: { status: string }) {
  const { data, error, loading, reload } = useApi<Flag[]>(`/admin/flags?status=${status}`);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const { t } = useLang();
  const dialog = useDialog();

  async function act(id: string, action: 'dismiss' | 'remove_report') {
    setActionError(null);
    setBusyId(id);
    try {
      await api(`/admin/flags/${id}`, { method: 'POST', body: { action } });
      await reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <ErrorBox error={error ?? actionError} onRetry={error ? reload : undefined} />
      <div className="space-y-3">
        {loading && !data && <CardSkeleton />}
        {data?.map((f) => (
          <article key={f.id} className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-start">
            <Thumb src={f.report?.photo_urls[0]} hidden={f.report?.photo_check === 'hidden'} category={f.report?.category} type={f.report?.type} className="h-20 w-20" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold text-ink">{f.report?.title ?? <span className="text-slate-400">{t('(deleted report)')}</span>}</h2>
                {f.report && <Badge value={f.report.type} />}
                {f.report && <Badge value={f.report.status} />}
              </div>
              {f.report?.description && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{f.report.description}</p>}
              <div className="mt-3 flex items-start gap-2 rounded-2xl bg-red-50 px-3.5 py-2.5 text-sm ring-1 ring-inset ring-red-100">
                <ShieldAlert size={16} className="mt-0.5 shrink-0 text-red-600" aria-hidden />
                <p>
                  <span className="font-semibold text-red-800">{t('Flag reason:')}</span> <span className="text-red-900/80">{f.reason}</span>
                </p>
              </div>
              <p className="mt-2 text-xs tabular-nums text-slate-400">{fmtDateTime(f.created_at)}</p>
            </div>
            {f.status === 'open' && (
              <div className="flex gap-2 sm:flex-col">
                <button className="btn-ghost btn-sm" disabled={busyId === f.id} onClick={() => act(f.id, 'dismiss')}>
                  <XCircle size={14} aria-hidden /> {t('Dismiss')}
                </button>
                <button
                  className="btn-danger btn-sm"
                  disabled={busyId === f.id}
                  onClick={async () => {
                    if (await dialog.confirm({ title: t('Remove this report from the platform?'), confirmLabel: t('Remove report'), danger: true })) void act(f.id, 'remove_report');
                  }}
                >
                  <Trash2 size={14} aria-hidden /> {t('Remove report')}
                </button>
              </div>
            )}
          </article>
        ))}
        {!loading && data?.length === 0 && (
          <div className="card">
            <Empty icon={FlagIcon} hint={status === 'open' ? t('The community has not flagged anything. All clear.') : undefined}>
              {t('Nothing to review.')}
            </Empty>
          </div>
        )}
      </div>
    </>
  );
}
