import { useState } from 'react';
import { Copy, Lock, Sparkles, XCircle } from 'lucide-react';
import { api, type Report } from '../lib/api';
import { fmtAgo, fmtDate, useApi } from '../lib/hooks';
import { Badge, CardSkeleton, Empty, ErrorBox, PageHeader, Segmented, Thumb } from '../components/ui';
import { useDialog } from '../components/dialog';
import { categoryName, colorName, useLang } from '../lib/i18n';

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

/** Ring showing the similarity score between the two reports. */
function SimilarityRing({ score }: { score: number }) {
  const { t } = useLang();
  const s = Math.max(0, Math.min(100, Math.round(score)));
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid h-20 w-20 shrink-0 place-items-center" role="img" aria-label={t('Similarity {n}%', { n: s })}>
      <svg viewBox="0 0 72 72" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="36" cy="36" r={r} fill="none" stroke="#ede9fe" strokeWidth="7" />
        <circle cx="36" cy="36" r={r} fill="none" stroke="#6d28d9" strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - s / 100)} />
      </svg>
      <div className="text-center leading-tight">
        <div className="text-lg font-bold tabular-nums text-ink">{s}%</div>
        <div className="text-[10px] text-slate-500">{t('Similar')}</div>
      </div>
    </div>
  );
}

function SideCard({ r, label, closed }: { r: Side; label: string; closed: boolean }) {
  const { t } = useLang();
  const keep = r?.has_accepted_request;
  return (
    <div className={`flex min-w-0 flex-1 gap-3 rounded-[20px] border p-3.5 ${closed ? 'border-red-200 bg-red-50/50' : keep ? 'border-teal-200 bg-teal-50/60' : 'border-line bg-white/50'}`}>
      <Thumb src={r?.photo_urls[0]} category={r?.category} type={r?.type} className="h-20 w-20" />
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-semibold text-slate-400">{label}</div>
        {r ? (
          <>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
              <h2 className="truncate font-bold text-ink">{r.title}</h2>
              <Badge value={r.status} />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {categoryName(r.category)} · {[colorName(r.color), r.brand].filter(Boolean).join(' · ') || '—'} · <span className="tabular-nums">{fmtDate(r.event_date)}</span>
            </p>
            {r.address_text && <p className="mt-0.5 truncate text-xs text-slate-500">{r.address_text}</p>}
            {r.description && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{r.description}</p>}
            {keep && (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-teal-100/80 px-2.5 py-0.5 text-xs font-semibold text-found">
                <Lock size={12} aria-hidden /> {t('Has an accepted request: keep this one')}
              </p>
            )}
          </>
        ) : (
          <p className="mt-1 text-sm text-slate-400">{t('(deleted report)')}</p>
        )}
      </div>
    </div>
  );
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

  const closable = (r: Side): r is NonNullable<Side> => !!r && !r.has_accepted_request && ['approved', 'matched'].includes(r.status);

  return (
    <>
      <PageHeader
        title={t('Possible duplicates')}
        subtitle={t('Two people may have reported the same item. The AI only suggests; you decide.')}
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
      <div className="space-y-4">
        {loading && !data && <CardSkeleton />}
        {data?.map((d) => {
          const older = d.other_report;
          const newer = d.report;
          const busy = busyId === d.id;
          return (
            <article key={d.id} className="card p-4 sm:p-5">
              <div className="flex flex-col items-stretch gap-3 lg:flex-row lg:items-center">
                <SideCard r={older} label={t('Earlier report')} closed={!!older && d.closed_report_id === older.id} />
                <div className="flex justify-center">
                  <SimilarityRing score={d.score} />
                </div>
                <SideCard r={newer} label={t('Newer report')} closed={!!newer && d.closed_report_id === newer.id} />
              </div>

              {(d.ai_reason || d.ai_confidence != null) && (
                <div className="mt-3 flex items-start gap-2.5 rounded-2xl bg-violet-50 px-4 py-3 text-sm ring-1 ring-inset ring-violet-100">
                  <Sparkles size={16} className="mt-0.5 shrink-0 text-violet-600" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-violet-900">{t('AI opinion')}</span>
                      {d.ai_confidence != null && (
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold tabular-nums text-violet-700">
                          {t('AI: same item ({n}%)', { n: Math.round(d.ai_confidence * 100) })}
                        </span>
                      )}
                    </div>
                    {d.ai_reason && <p className="mt-1 text-violet-950/80">{d.ai_reason}</p>}
                  </div>
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2">
                {d.status === 'open' && (
                  <>
                    <button className="btn-danger btn-sm min-h-9" disabled={busy || !closable(newer)} onClick={() => closable(newer) && closeOne(d, newer)}>
                      <Copy size={14} aria-hidden /> {t('Close the newer one as duplicate')}
                    </button>
                    <button className="btn-danger-ghost btn-sm min-h-9" disabled={busy || !closable(older)} onClick={() => closable(older) && closeOne(d, older)}>
                      <Copy size={14} aria-hidden /> {t('Close the earlier one as duplicate')}
                    </button>
                    <button className="btn-ghost btn-sm min-h-9" disabled={busy} onClick={() => act(d.id, { action: 'dismiss' })}>
                      <XCircle size={14} aria-hidden /> {t('Not the same item')}
                    </button>
                  </>
                )}
                {d.status !== 'open' && <Badge value={d.status} />}
                <span className="ms-auto text-xs text-slate-400">{fmtAgo(d.created_at)}</span>
              </div>
            </article>
          );
        })}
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
