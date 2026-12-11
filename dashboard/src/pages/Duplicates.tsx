import { useState } from 'react';
import { Copy, Lock, Sparkles, XCircle } from 'lucide-react';
import { api, type Report } from '../lib/api';
import { fmtDate, fmtDateTime, useApi } from '../lib/hooks';
import { Badge, CardSkeleton, Empty, ErrorBox, PageHeader, Segmented, Thumb } from '../components/ui';
import { useDialog } from '../components/dialog';
import { categoryName, useLang } from '../lib/i18n';

type Side = (Report & { has_accepted_request: boolean }) | null;

/** Two reports of the same type by different people that may describe the same item (migration 0012). */
interface Duplicate {
  id: string;
  report_id: string;
  other_report_id: string;
  score: number;
  ai_confidence: number | null;
  ai_reason: string | null;
  status: 'open' | 'confirmed' | 'dismissed';
  closed_report_id: string | null;
  created_at: string;
  report: Side;
  other_report: Side;
}

export default function DuplicatesPage() {
  const [status, setStatus] = useState('open');
  const { data, error, loading, reload } = useApi<Duplicate[]>(`/admin/duplicates?status=${status}`);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const { t } = useLang();
  const dialog = useDialog();

  async function act(id: string, body: { action: 'confirm'; close_report_id: string } | { action: 'dismiss' }) {
    setActionError(null);
    setBusyId(id);
    try {
      await api(`/admin/duplicates/${id}`, { method: 'POST', body });
      await reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  async function closeOne(d: Duplicate, r: Report) {
    const ok = await dialog.confirm({
      title: t('Close “{title}” as a duplicate?', { title: r.title }),
      message: t('The report is hidden and its owner is told that another report describes the same item. The other report stays open.'),
      confirmLabel: t('Close as duplicate'),
      danger: true,
    });
    if (ok) void act(d.id, { action: 'confirm', close_report_id: r.id });
  }

  return (
    <>
      <PageHeader
        title={t('Possible duplicates')}
        subtitle={t('Two people may have reported the same item. The AI only suggests; you decide.')}
        icon={Copy}
        actions={
          <Segmented
            label={t('Status')}
            value={status}
            onChange={setStatus}
            options={[
              { value: 'open', label: t('Open') },
              { value: 'confirmed', label: t('Confirmed') },
              { value: 'dismissed', label: t('Dismissed') },
            ]}
          />
        }
      />
      <ErrorBox error={error ?? actionError} onRetry={error ? reload : undefined} />
      <div className="space-y-3">
        {loading && !data && <CardSkeleton />}
        {data?.map((d) => (
          <article key={d.id} className="card p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded-full bg-brand-50 px-2.5 py-0.5 font-semibold tabular-nums text-brand-700 ring-1 ring-inset ring-brand-100">
                {t('Similarity {n}%', { n: Math.round(d.score) })}
              </span>
              {d.ai_confidence != null && (
                <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-0.5 font-medium tabular-nums text-violet-700 ring-1 ring-inset ring-violet-100">
                  <Sparkles size={13} aria-hidden /> {t('AI: same item ({n}%)', { n: Math.round(d.ai_confidence * 100) })}
                </span>
              )}
              <span className="text-xs tabular-nums text-slate-400">{fmtDateTime(d.created_at)}</span>
            </div>
            {d.ai_reason && <p className="mb-3 text-sm text-slate-600">{d.ai_reason}</p>}
            <div className="grid gap-3 md:grid-cols-2">
              {[d.other_report, d.report].map((r, i) => (
                <div key={i} className={`flex gap-3 rounded-xl border p-3 ${r && d.closed_report_id === r.id ? 'border-red-200 bg-red-50/40' : 'border-line'}`}>
                  <Thumb src={r?.photo_urls[0]} className="h-20 w-20 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{i === 0 ? t('Earlier report') : t('Newer report')}</div>
                    {r ? (
                      <>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <h2 className="font-semibold text-ink">{r.title}</h2>
                          <Badge value={r.type} />
                          <Badge value={r.status} />
                        </div>
                        <p className="mt-1 text-xs text-slate-500">
                          {categoryName(r.category)} · {[r.color, r.brand].filter(Boolean).join(' · ') || '—'} · <span className="tabular-nums">{fmtDate(r.event_date)}</span>
                        </p>
                        {r.address_text && <p className="mt-0.5 truncate text-xs text-slate-500">{r.address_text}</p>}
                        {r.description && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{r.description}</p>}
                        {r.has_accepted_request && (
                          <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-amber-700">
                            <Lock size={13} aria-hidden /> {t('Has an accepted request: keep this one')}
                          </p>
                        )}
                        {d.status === 'open' && (
                          <button
                            className="btn-danger btn-sm mt-2"
                            disabled={busyId === d.id || r.has_accepted_request || !['approved', 'matched'].includes(r.status)}
                            onClick={() => closeOne(d, r)}
                          >
                            <Copy size={14} aria-hidden /> {t('Close this one as duplicate')}
                          </button>
                        )}
                      </>
                    ) : (
                      <p className="mt-1 text-sm text-slate-400">{t('(deleted report)')}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
            {d.status === 'open' && (
              <div className="mt-3 flex justify-end">
                <button className="btn-ghost btn-sm" disabled={busyId === d.id} onClick={() => act(d.id, { action: 'dismiss' })}>
                  <XCircle size={14} aria-hidden /> {t('Not the same item')}
                </button>
              </div>
            )}
          </article>
        ))}
        {!loading && data?.length === 0 && (
          <div className="card">
            <Empty icon={Copy} hint={status === 'open' ? t('No possible duplicates right now.') : undefined}>
              {t('Nothing to review.')}
            </Empty>
          </div>
        )}
      </div>
    </>
  );
}
