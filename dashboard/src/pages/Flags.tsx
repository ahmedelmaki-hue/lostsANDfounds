import { useState } from 'react';
import { Flag as FlagIcon, ShieldAlert, Trash2, XCircle } from 'lucide-react';
import { api, type Report } from '../lib/api';
import { fmtDateTime, useApi } from '../lib/hooks';
import { Badge, CardSkeleton, Empty, ErrorBox, PageHeader, Segmented, Thumb } from '../components/ui';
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

export default function FlagsPage() {
  const [status, setStatus] = useState('open');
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
      <PageHeader
        title={t('Flagged content')}
        subtitle={t('Reports that users marked as suspicious, fake or abusive')}
        icon={FlagIcon}
        actions={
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
        }
      />
      <ErrorBox error={error ?? actionError} onRetry={error ? reload : undefined} />
      <div className="space-y-3">
        {loading && !data && <CardSkeleton />}
        {data?.map((f) => (
          <article key={f.id} className="card flex flex-col gap-4 p-4 sm:flex-row sm:items-start">
            <Thumb src={f.report?.photo_urls[0]} className="h-20 w-20" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold text-ink">{f.report?.title ?? <span className="text-slate-400">{t('(deleted report)')}</span>}</h2>
                {f.report && <Badge value={f.report.type} />}
                {f.report && <Badge value={f.report.status} />}
              </div>
              {f.report?.description && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{f.report.description}</p>}
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-100 bg-red-50/60 px-3 py-2 text-sm">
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
