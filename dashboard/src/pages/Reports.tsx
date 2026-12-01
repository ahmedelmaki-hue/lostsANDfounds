import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, Check, ExternalLink, FileText, Flag, ImageOff, Loader2, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import { api, type Report } from '../lib/api';
import { fmtDate, fmtDateTime, useApi } from '../lib/hooks';
import { Badge, Drawer, Empty, ErrorBox, Field, PageHeader, ScoreBar, SearchInput, Segmented, TableSkeleton, Thumb } from '../components/ui';
import { useDialog } from '../components/dialog';
import { categoryName, cityName, colorName, useLang, valueLabel } from '../lib/i18n';

const STATUSES = ['pending', 'approved', 'matched', 'returned', 'rejected', 'closed'];

interface ReportDetail extends Report {
  rejection_reason: string | null;
  ai_error: string | null;
  flags: { id: string; reason: string; status: string; created_at: string }[];
  matches: { id: string; lost_report_id: string; found_report_id: string; score: number; ai_score: number | null; reasons: string; status: string }[];
}

export default function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? 'pending';
  const type = params.get('type') ?? '';
  const [q, setQ] = useState(params.get('q') ?? '');
  const [selected, setSelected] = useState<string | null>(null);
  const { t } = useLang();

  const qs = new URLSearchParams({ limit: '100', ...(status !== 'all' && { status }), ...(type && { type }), ...(params.get('q') && { q: params.get('q')! }) });
  const { data, error, loading, reload } = useApi<{ items: (Report & { open_flags: number })[]; total: number }>(`/admin/reports?${qs}`);

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next);
  };

  const filtered = Boolean(type || params.get('q'));

  return (
    <>
      <PageHeader title={t('Reports')} subtitle={data ? t('{n} report(s)', { n: data.total }) : t('Review, approve and moderate reports')} icon={FileText} />

      <div className="card mb-4 flex flex-col gap-3 p-3 xl:flex-row xl:items-center">
        <Segmented
          label={t('Status')}
          value={status}
          onChange={(s) => setParam('status', s)}
          options={[...STATUSES, 'all'].map((s) => ({ value: s, label: valueLabel(s) }))}
        />
        <div className="flex flex-1 flex-wrap items-center gap-2 xl:justify-end">
          <select className="input w-auto" value={type} onChange={(e) => setParam('type', e.target.value)} aria-label={t('Type')}>
            <option value="">{t('Lost & found')}</option>
            <option value="lost">{t('Lost only')}</option>
            <option value="found">{t('Found only')}</option>
          </select>
          <SearchInput value={q} onChange={setQ} onSubmit={(v) => setParam('q', v)} placeholder={t('Search title / description')} className="w-full min-w-0 flex-1 sm:w-72 sm:flex-none" />
        </div>
      </div>

      <ErrorBox error={error} onRetry={reload} />
      <div className={`card overflow-hidden ${error && !data ? 'hidden' : ''}`}>
        <div className="scroll-thin max-h-[calc(100vh-290px)] min-h-[300px] overflow-auto">
          <table className="table">
            <thead>
              <tr>
                <th className="th">{t('Item')}</th>
                <th className="th">{t('Type')}</th>
                <th className="th">{t('Category')}</th>
                <th className="th">{t('City')}</th>
                <th className="th">{t('Date')}</th>
                <th className="th">{t('AI')}</th>
                <th className="th">{t('Status')}</th>
                <th className="th">{t('Submitted')}</th>
              </tr>
            </thead>
            <tbody>
              {loading && !data && <TableSkeleton cols={8} />}
              {data?.items.map((r) => (
                <tr
                  key={r.id}
                  className={`tr-hover cursor-pointer ${selected === r.id ? 'bg-brand-50/60' : ''}`}
                  onClick={() => setSelected(r.id)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setSelected(r.id))}
                  tabIndex={0}
                  aria-label={r.title}
                >
                  <td className="td">
                    <div className="flex items-center gap-3">
                      <Thumb src={r.photo_urls[0]} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="max-w-[260px] truncate font-medium text-ink">{r.title}</span>
                          {r.open_flags > 0 && (
                            <Badge value="open">
                              <Flag size={11} aria-hidden /> {r.open_flags}
                            </Badge>
                          )}
                          {r.ai_attributes?.photo_matches_report === false && (
                            <span title={r.ai_attributes.photo_issue ?? t('The photo does not match the report')} className="inline-flex text-amber-600">
                              <ImageOff size={14} aria-label={t('The photo does not match the report')} />
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">{t('by {name}', { name: r.owner.display_name ?? t('User') })}</div>
                      </div>
                    </div>
                  </td>
                  <td className="td">
                    <Badge value={r.type} />
                  </td>
                  <td className="td whitespace-nowrap text-slate-700">{categoryName(r.category)}</td>
                  <td className="td whitespace-nowrap text-slate-700">{cityName(r.city) || '—'}</td>
                  <td className="td whitespace-nowrap tabular-nums text-slate-700">{fmtDate(r.event_date)}</td>
                  <td className="td">
                    <Badge value={r.ai_status} />
                  </td>
                  <td className="td">
                    <Badge value={r.status} />
                  </td>
                  <td className="td whitespace-nowrap tabular-nums text-slate-500">{fmtDateTime(r.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && data?.items.length === 0 && (
            <Empty icon={FileText} hint={filtered ? t('Try a different search or filter.') : undefined}>
              {t('No reports here.')}
            </Empty>
          )}
        </div>
        {loading && data && (
          <div className="flex items-center justify-center gap-2 border-t border-line py-2 text-xs text-slate-500">
            <Loader2 size={13} className="animate-spin" aria-hidden /> {t('Loading…')}
          </div>
        )}
      </div>

      <ReportDrawer id={selected} onClose={() => setSelected(null)} onChanged={reload} />
    </>
  );
}

function Section({ title, icon, children, className = '' }: { title: string; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={className}>
      <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Full report review panel (details, AI analysis, flags, matches, approve / reject / delete).
 *  Used by the Reports table and by the Map page. */
export function ReportDrawer({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const { data: r, error, loading, reload } = useApi<ReportDetail>(id ? `/admin/reports/${id}` : null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const { t } = useLang();
  const dialog = useDialog();

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setActionError(null);
    try {
      await fn();
      await reload();
      onChanged();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const ready = r && r.id === id;
  const ai = ready ? r.ai_attributes : null;
  const keywords = ai ? [...(ai.keywords_en ?? []), ...(ai.keywords_ar ?? [])] : [];

  const footer = ready ? (
    <div className="space-y-3">
      {r.status !== 'rejected' && (
        <div className="flex gap-2">
          <input className="input" placeholder={t('Reason for rejection')} aria-label={t('Reason for rejection')} value={reason} onChange={(e) => setReason(e.target.value)} />
          <button
            className="btn-danger shrink-0"
            disabled={busy || reason.trim().length < 3}
            onClick={() => act(() => api(`/admin/reports/${r.id}/review`, { method: 'POST', body: { decision: 'reject', reason } }))}
          >
            <X size={15} aria-hidden /> {t('Reject')}
          </button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {r.status !== 'approved' && r.status !== 'matched' && (
          <button className="btn-success" disabled={busy} onClick={() => act(() => api(`/admin/reports/${r.id}/review`, { method: 'POST', body: { decision: 'approve' } }))}>
            {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Check size={15} aria-hidden />} {t('Approve & publish')}
          </button>
        )}
        <button
          className="btn-danger-ghost ms-auto"
          disabled={busy}
          onClick={async () => {
            const ok = await dialog.confirm({ title: t('Delete this report permanently? This cannot be undone.'), confirmLabel: t('Delete'), danger: true });
            if (ok) void act(() => api(`/reports/${r.id}`, { method: 'DELETE' })).then(onClose);
          }}
        >
          <Trash2 size={15} aria-hidden /> {t('Delete')}
        </button>
      </div>
    </div>
  ) : undefined;

  return (
    <Drawer
      open={Boolean(id)}
      onClose={onClose}
      title={ready ? r.title : t('Report')}
      subtitle={
        ready ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge value={r.type} />
            <Badge value={r.status} />
          </div>
        ) : undefined
      }
      footer={footer}
    >
      <ErrorBox error={error ?? actionError} onRetry={error ? reload : undefined} />
      {!ready && loading && (
        <div className="space-y-4" aria-hidden>
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton aspect-square rounded-xl" />
            ))}
          </div>
          <div className="skeleton h-4 w-2/3" />
          <div className="skeleton h-4 w-1/2" />
          <div className="skeleton h-28 w-full rounded-xl" />
        </div>
      )}
      {ready && (
        <div className="space-y-6">
          {r.photo_urls.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {r.photo_urls.map((u) => (
                <a key={u} href={u} target="_blank" rel="noreferrer" className="group relative overflow-hidden rounded-xl ring-1 ring-black/5">
                  <img src={u} alt="" className="aspect-square w-full object-cover transition-transform duration-300 group-hover:scale-105" />
                  <span className="absolute end-2 top-2 grid h-7 w-7 place-items-center rounded-lg bg-white/90 text-slate-700 opacity-0 shadow transition-opacity group-hover:opacity-100">
                    <ExternalLink size={13} aria-hidden />
                  </span>
                </a>
              ))}
            </div>
          )}

          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-line bg-slate-50/60 p-4 sm:grid-cols-3">
            <Field label={t('Category')}>{categoryName(r.category)}</Field>
            <Field label={t('Date')}>{fmtDate(r.event_date)}</Field>
            <Field label={t('City')}>{cityName(r.city) || t('no city')}</Field>
            <Field label={t('Colour')}>{colorName(r.color) || '—'}</Field>
            <Field label={t('Brand')}>{r.brand ?? '—'}</Field>
            <Field label={t('Reported by')}>{r.owner.display_name ?? t('User')}</Field>
            {r.address_text && (
              <div className="col-span-full">
                <Field label={t('Place')}>{r.address_text}</Field>
              </div>
            )}
          </dl>

          <Section title={t('Description')}>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{r.description || '—'}</p>
          </Section>

          <section className="overflow-hidden rounded-xl border border-violet-200/80 bg-gradient-to-b from-violet-50/80 to-white">
            <div className="flex items-center justify-between gap-2 border-b border-violet-100 px-4 py-3">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-violet-900">
                <Sparkles size={16} className="text-violet-600" aria-hidden />
                {t('AI analysis (Claude Haiku)')}
              </h3>
              <Badge value={r.ai_status} />
            </div>
            <div className="space-y-3 p-4 text-sm">
              {ai ? (
                <>
                  <p dir="ltr" className="text-left text-slate-800">
                    {ai.summary_en}
                  </p>
                  <p dir="rtl" className="text-right text-slate-800">
                    {ai.summary_ar}
                  </p>
                  <dl className="grid grid-cols-2 gap-3 rounded-lg bg-white/70 p-3 ring-1 ring-violet-100 sm:grid-cols-4">
                    <Field label={t('Item')}>{ai.item_type}</Field>
                    <Field label={t('Colours')}>{ai.colors.map(colorName).join(', ') || '—'}</Field>
                    <Field label={t('Brand')}>{ai.brand ?? '—'}</Field>
                    <Field label={t('Model')}>{ai.model ?? '—'}</Field>
                  </dl>
                  {ai.distinguishing_marks?.length ? <p className="text-slate-600">{t('Marks: {marks}', { marks: ai.distinguishing_marks.join('; ') })}</p> : null}
                  {keywords.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {keywords.map((k, i) => (
                        <span key={`${k}-${i}`} className="rounded-md bg-white px-2 py-0.5 text-xs text-violet-800 ring-1 ring-violet-200">
                          {k}
                        </span>
                      ))}
                    </div>
                  )}
                  {ai.photo_matches_report === false && (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 font-medium text-amber-800">
                      <ImageOff size={16} className="mt-0.5 shrink-0" aria-hidden />
                      <div>
                        {t('The photo does not seem to show the reported item — check it before approving.')}
                        {ai.photo_issue && <div className="mt-1 font-normal text-amber-700">{ai.photo_issue}</div>}
                      </div>
                    </div>
                  )}
                  {ai.contains_sensitive_document && (
                    <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 font-medium text-red-700">
                      <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
                      {t('⚠ The photo may show a sensitive document — consider rejecting or asking the user to re-upload.').replace(/^⚠\s*/, '')}
                    </div>
                  )}
                </>
              ) : (
                <p className="text-slate-600">{r.ai_error ?? t('Not analysed yet.')}</p>
              )}
              <button className="btn-ghost btn-sm" disabled={busy} onClick={() => act(() => api(`/admin/reports/${r.id}/rematch`, { method: 'POST' }))}>
                <RefreshCw size={14} className={busy ? 'animate-spin' : ''} aria-hidden /> {t('Re-run analysis & matching')}
              </button>
            </div>
          </section>

          {r.matches.length > 0 && (
            <Section title={t('Proposed matches')}>
              <ul className="space-y-2">
                {r.matches.map((m) => (
                  <li key={m.id} className="rounded-xl border border-line p-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <ScoreBar score={Number(m.score)} />
                      <Badge value={m.status} />
                    </div>
                    <p className="mt-2 text-slate-600">{m.reasons}</p>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {r.flags.length > 0 && (
            <Section title={t('User flags')} icon={<Flag size={13} className="text-red-500" aria-hidden />}>
              <ul className="divide-y divide-line rounded-xl border border-line">
                {r.flags.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-sm">
                    <Badge value={f.status} />
                    <span className="flex-1 text-slate-700">{f.reason}</span>
                    <span className="text-xs tabular-nums text-slate-400">{fmtDateTime(f.created_at)}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {r.rejection_reason && (
            <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50/70 p-3 text-sm text-red-700">
              <X size={16} className="mt-0.5 shrink-0" aria-hidden />
              {t('Rejection reason: {reason}', { reason: r.rejection_reason })}
            </div>
          )}
        </div>
      )}
    </Drawer>
  );
}
