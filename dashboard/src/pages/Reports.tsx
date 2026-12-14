import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CircleCheck,
  Clock,
  ExternalLink,
  FileText,
  Flag,
  ImageOff,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { api, type Report, type Stats } from '../lib/api';
import { fmtAgo, fmtDate, fmtDateTime, useApi, useMediaQuery } from '../lib/hooks';
import { Badge, CardSkeleton, Drawer, Empty, ErrorBox, Fact, PageHeader, ScoreBar, Thumb, TypeText } from '../components/ui';
import { useDialog } from '../components/dialog';
import { categoryName, cityName, colorName, useLang, valueLabel } from '../lib/i18n';

const STATUSES = ['pending', 'matched', 'returned', 'approved', 'rejected', 'closed'];

/**
 * One row for both filters: everything and the type in a pressed-in capsule of their own, then the status. A type and a status can be on
 * together (lost + pending); pressing an active one again takes it off.
 */
function FilterRow({ type, status, countOf, onChange }: { type: string; status: string; countOf: (v: string) => number | undefined; onChange: (type: string, status: string) => void }) {
  const { t } = useLang();
  const row = useRef<HTMLDivElement>(null);
  // On phones the row scrolls sideways: bring the active filter to the middle, again once its number has arrived.
  const shown = countOf(status !== 'all' ? status : type || 'all');
  const total = countOf('all');
  useEffect(() => {
    const center = () => {
      const box = row.current;
      const on = [...(box?.querySelectorAll('[aria-pressed="true"]') ?? [])].pop()?.getBoundingClientRect();
      if (!box || !on) return;
      const r = box.getBoundingClientRect();
      box.scrollLeft += on.left + on.width / 2 - (r.left + r.width / 2);
    };
    center();
    void document.fonts.ready.then(center);
  }, [type, status, shown, total]);

  const chip = (value: string, label: string, active: boolean, onClick: () => void, look: { idle?: string; on?: string; dot?: string } = {}) => {
    const n = countOf(value);
    return (
      <button
        key={value}
        type="button"
        aria-pressed={active}
        onClick={onClick}
        className={`flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-sm transition-colors duration-150 sm:px-4 ${active ? `glass-tint font-semibold text-white ${look.on ?? 'bg-brand-500'}` : `hover:bg-white/70 ${look.idle ?? 'text-slate-600'}`}`}
      >
        {look.dot && <span className={`h-2 w-2 shrink-0 rounded-full ${active ? 'bg-white' : look.dot}`} aria-hidden />}
        {label}
        {n != null && <span className={`rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${active ? 'bg-white/20 text-white' : 'bg-slate-500/10 text-slate-500'}`}>{n}</span>}
      </button>
    );
  };
  const pickType = (v: string) => onChange(type === v ? '' : v, status);

  return (
    <div ref={row} role="group" aria-label={t('Filter reports')} className="glass-card mb-4 flex max-w-full items-center gap-0.5 overflow-x-auto rounded-[28px] p-1 [scrollbar-width:none] sm:flex-wrap">
      <div role="group" aria-label={t('Type')} className="glass-well me-1 flex shrink-0 sm:me-2 gap-0.5 rounded-full p-1">
        {chip('all', t('All'), !type && status === 'all', () => onChange('', 'all'), { idle: 'font-bold text-ink' })}
        {chip('lost', t('Lost'), type === 'lost', () => pickType('lost'), { idle: 'font-bold text-lost', on: 'bg-lost', dot: 'bg-lost' })}
        {chip('found', t('Found'), type === 'found', () => pickType('found'), { idle: 'font-bold text-found', on: 'bg-found', dot: 'bg-found' })}
      </div>
      {STATUSES.map((v) => chip(v, valueLabel(v), status === v, () => onChange(type, status === v ? 'all' : v)))}
    </div>
  );
}

interface ReportDetail extends Report {
  rejection_reason: string | null;
  ai_error: string | null;
  flags: { id: string; reason: string; status: string; created_at: string }[];
  matches: { id: string; lost_report_id: string; found_report_id: string; score: number; ai_score: number | null; reasons: string; status: string }[];
}

type ListItem = Report & { open_flags: number };

/** Something in the report needs a closer look before approving. */
const needsCare = (r: Report) => r.ai_attributes?.photo_matches_report === false || r.ai_attributes?.contains_sensitive_document === true;

const typing = (e: KeyboardEvent) => {
  const el = e.target as HTMLElement | null;
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || !!el.closest('[role="dialog"],[role="alertdialog"]'));
};

export default function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? 'pending';
  const type = params.get('type') ?? '';
  const q = params.get('q') ?? '';
  const [selected, setSelected] = useState<string | null>(params.get('id'));
  const wide = useMediaQuery('(min-width: 1280px)');
  const { t } = useLang();

  const qs = new URLSearchParams({ limit: '100', ...(status !== 'all' && { status }), ...(type && { type }), ...(q && { q }) });
  const { data, error, loading, reload } = useApi<{ items: ListItem[]; total: number }>(`/admin/reports?${qs}`);
  const stats = useApi<Stats>('/admin/stats');

  const show = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    next.delete('id');
    setParams(next);
    setSelected(null);
  };

  const items = data?.items ?? [];
  // On wide screens the review panel always shows a report: the chosen one, else the first in the queue.
  const current = selected ?? (wide ? (items[0]?.id ?? null) : null);
  const index = items.findIndex((r) => r.id === current);

  const move = useCallback(
    (step: number) => {
      if (!items.length) return;
      const next = items[Math.min(items.length - 1, Math.max(0, (index < 0 ? 0 : index) + step))];
      setSelected(next.id);
      document.getElementById(`report-${next.id}`)?.scrollIntoView({ block: 'nearest' });
    },
    [items, index],
  );

  useEffect(() => {
    if (!wide) return;
    const onKey = (e: KeyboardEvent) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'j' || e.key === 'J') move(1);
      else if (e.key === 'k' || e.key === 'K') move(-1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [wide, move]);

  /** After approve / reject / delete the report usually leaves this tab: go on to the next one. */
  const decided = () => {
    const next = items[index + 1] ?? items[index - 1];
    setSelected(next ? next.id : null);
    void reload();
    void stats.reload();
  };

  const s = stats.data;
  const totals: Record<string, number | undefined> = s
    ? { all: s.totals.reports, lost: s.totals.lost, found: s.totals.found, pending: s.totals.pending, matched: s.totals.matched, returned: s.totals.returned }
    : {};
  /** The number on a filter is what pressing it lists, so the platform totals only show where they still hold. */
  const countOf = (v: string) => {
    if (v === (status !== 'all' ? status : type || 'all')) return data?.total;
    if (q) return undefined;
    if (v === 'all') return totals.all;
    if (v === 'lost' || v === 'found') return status === 'all' ? totals[v] : undefined;
    return type ? undefined : totals[v];
  };
  const filtered = Boolean(type || q);

  return (
    <>
      <PageHeader
        title={t('Reports')}
        subtitle={t('Review, approve and moderate reports')}
        actions={
          q && (
            <button type="button" className="btn-ghost min-h-11 max-w-full" onClick={() => show({ q: '' })} title={t('Clear search')}>
              <Search size={16} className="shrink-0 text-slate-500" aria-hidden />
              <span className="truncate">{t('Results for “{q}”', { q })}</span>
              <X size={16} className="shrink-0" aria-label={t('Clear search')} />
            </button>
          )
        }
      />

      <FilterRow type={type} status={status} countOf={countOf} onChange={(ty, st) => show({ type: ty, status: st })} />

      <ErrorBox error={error} onRetry={reload} />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(320px,400px)_1fr]">
        {/* Queue */}
        <section className={`flex flex-col rounded-[32px] border border-white/60 bg-white/25 p-2 ${error && !data ? 'hidden' : ''}`} aria-label={t('Reports')}>
          <div className="scroll-thin space-y-2 overflow-y-auto p-0.5 xl:max-h-[calc(100vh-330px)] xl:min-h-[360px]">
            {loading && !data && <CardSkeleton count={4} />}
            {items.map((r) => {
              const active = r.id === current;
              return (
                <button
                  key={r.id}
                  id={`report-${r.id}`}
                  type="button"
                  onClick={() => setSelected(r.id)}
                  aria-current={active ? 'true' : undefined}
                  className={`card flex w-full cursor-pointer items-center gap-3 p-3 text-start transition ${active ? 'ring-2 ring-brand-500' : 'card-hover'}`}
                >
                  <Thumb src={r.photo_urls[0]} category={r.category} type={r.type} className="h-14 w-14" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-bold text-ink">{r.title}</span>
                      <TypeText type={r.type} />
                    </span>
                    <span className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                      <MapPin size={12} className="shrink-0" aria-hidden />
                      <span className="truncate">
                        {r.address_text || cityName(r.city) || t('no city')} · {fmtAgo(r.created_at)}
                      </span>
                    </span>
                    {status === 'all' && (
                      <span className="mt-1 block">
                        <Badge value={r.status} />
                      </span>
                    )}
                  </span>
                  {r.open_flags > 0 && (
                    <Badge value="open">
                      <Flag size={11} aria-hidden /> {r.open_flags}
                    </Badge>
                  )}
                  {needsCare(r) && (
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-700" title={r.ai_attributes?.photo_issue ?? t('The photo does not match the report')}>
                      <AlertTriangle size={15} aria-label={t('The photo does not match the report')} />
                    </span>
                  )}
                </button>
              );
            })}
            {!loading && data?.items.length === 0 && (
              <Empty icon={FileText} hint={filtered ? t('Try a different search or filter.') : undefined}>
                {t('No reports here.')}
              </Empty>
            )}
            {loading && data && (
              <div className="flex items-center justify-center gap-2 py-2 text-xs text-slate-500">
                <Loader2 size={13} className="animate-spin" aria-hidden /> {t('Loading…')}
              </div>
            )}
          </div>
          {wide && items.length > 0 && (
            <div className="mt-2 flex items-center justify-between gap-2 glass-card rounded-full px-4 py-2 text-xs text-slate-500" aria-hidden>
              <span className="flex items-center gap-1.5">
                <kbd className="kbd">A</kbd> {t('Approve')}
              </span>
              <span className="flex items-center gap-1.5">
                <kbd className="kbd">R</kbd> {t('Reject')}
              </span>
              <span className="flex items-center gap-1.5">
                <kbd className="kbd">J / K</kbd> {t('Move')}
              </span>
            </div>
          )}
        </section>

        {/* Review panel (wide screens) */}
        {wide && (
          <div className="sticky top-[104px]">
            {current ? (
              <ReportPanel key={current} id={current} onChanged={reload} onDecided={decided} />
            ) : (
              !loading && (
                <div className="card">
                  <Empty icon={FileText}>{t('Nothing to review.')}</Empty>
                </div>
              )
            )}
          </div>
        )}
      </div>

      {!wide && <ReportDrawer id={selected} onClose={() => setSelected(null)} onChanged={reload} />}
    </>
  );
}

// ---------- Review ----------

/** Loads one report and runs the review actions on it. */
function useReview(id: string | null, after: { changed: () => void; decided?: () => void }) {
  const { data: r, error, loading, reload } = useApi<ReportDetail>(id ? `/admin/reports/${id}` : null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const { t } = useLang();
  const dialog = useDialog();

  async function act(fn: () => Promise<unknown>, final = false) {
    setBusy(true);
    setActionError(null);
    try {
      await fn();
      if (final && after.decided) after.decided();
      else {
        await reload();
        after.changed();
      }
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const ready = r && r.id === id ? r : null;
  return {
    r: ready,
    error,
    loading,
    reload,
    busy,
    actionError,
    canApprove: !!ready && ready.status !== 'approved' && ready.status !== 'matched',
    canReject: !!ready && ready.status !== 'rejected',
    approve: () => ready && act(() => api(`/admin/reports/${ready.id}/review`, { method: 'POST', body: { decision: 'approve' } }), true),
    reject: async () => {
      if (!ready) return;
      const reason = await dialog.prompt({ title: t('Reject this report?'), label: t('Reason for rejection'), minLength: 3, confirmLabel: t('Reject'), danger: true });
      if (reason) void act(() => api(`/admin/reports/${ready.id}/review`, { method: 'POST', body: { decision: 'reject', reason } }), true);
    },
    rematch: () => ready && act(() => api(`/admin/reports/${ready.id}/rematch`, { method: 'POST' })),
    remove: async (then?: () => void) => {
      if (!ready) return;
      const ok = await dialog.confirm({ title: t('Delete this report permanently? This cannot be undone.'), confirmLabel: t('Delete'), danger: true });
      if (ok) void act(() => api(`/reports/${ready.id}`, { method: 'DELETE' }), true).then(then);
    },
  };
}

type Review = ReturnType<typeof useReview>;

function Section({ title, icon, children }: { title: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold text-slate-500">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

function ReviewSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="flex gap-4">
        <div className="skeleton h-40 w-40 shrink-0 rounded-2xl" />
        <div className="flex-1 space-y-3 py-2">
          <div className="skeleton h-6 w-2/3" />
          <div className="skeleton h-4 w-full" />
          <div className="skeleton h-4 w-1/2" />
        </div>
      </div>
      <div className="skeleton h-16 w-full rounded-2xl" />
      <div className="skeleton h-28 w-full rounded-2xl" />
    </div>
  );
}

/** Photo, facts, AI analysis, matches and flags of one report. */
function ReportBody({ review, compact = false }: { review: Review; compact?: boolean }) {
  const { r, busy } = review;
  const { t, lang } = useLang();
  if (!r) return null;
  const ai = r.ai_attributes;
  const keywords = ai ? (lang === 'ar' ? (ai.keywords_ar ?? []) : (ai.keywords_en ?? [])) : [];
  const aiChips = ai
    ? ([
        [t('Item'), ai.item_type],
        [t('Colours'), ai.colors.map(colorName).join('، ')],
        [t('Brand'), ai.brand],
        [t('Model'), ai.model],
      ] as const).filter(([, v]) => v)
    : [];

  return (
    <div className="space-y-5">
      <div className={`flex flex-col gap-5 ${compact ? '' : 'md:flex-row'}`}>
        {r.photo_urls[0] ? (
          <a href={r.photo_urls[0]} target="_blank" rel="noreferrer" className={`group relative block shrink-0 overflow-hidden rounded-[22px] ring-1 ring-black/5 ${compact ? 'aspect-video w-full' : 'aspect-square w-full md:w-48'}`}>
            <img src={r.photo_urls[0]} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
            <span className="absolute end-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-white/90 text-slate-700 opacity-0 shadow transition-opacity group-hover:opacity-100">
              <ExternalLink size={14} aria-hidden />
            </span>
          </a>
        ) : (
          !compact && <Thumb category={r.category} type={r.type} className="aspect-square w-full md:h-48 md:w-48 [&>svg]:h-14 [&>svg]:w-14" />
        )}
        <div className="min-w-0 flex-1">
          {!compact && (
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h2 className="text-2xl font-bold leading-snug text-ink">{r.title}</h2>
                <Badge value={r.type} />
              </div>
              <Badge value={r.status} />
            </div>
          )}
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-600">{r.description || '—'}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className="chip">{categoryName(r.category)}</span>
            {r.color && <span className="chip">{colorName(r.color)}</span>}
            <span className="chip">{r.brand ?? t('No brand')}</span>
          </div>
          {r.photo_urls.length > 1 && (
            <div className="mt-3 flex gap-2">
              {r.photo_urls.slice(1).map((u) => (
                <a key={u} href={u} target="_blank" rel="noreferrer" className="overflow-hidden rounded-xl ring-1 ring-black/5">
                  <img src={u} alt="" className="h-14 w-14 object-cover" />
                </a>
              ))}
            </div>
          )}
        </div>
      </div>

      <dl className={`grid gap-2 ${compact ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4'}`}>
        <Fact icon={MapPin} label={t('Place')}>
          {r.address_text || cityName(r.city) || t('no city')}
        </Fact>
        <Fact icon={CalendarDays} label={t('Date')}>
          {fmtDate(r.event_date)}
        </Fact>
        <Fact icon={UserRound} label={t('Reported by')}>
          {r.owner.display_name ?? t('User')}
        </Fact>
        <Fact icon={Clock} label={t('Submitted')}>
          {fmtAgo(r.created_at)}
        </Fact>
      </dl>

      <section className="rounded-[22px] bg-sky-50/90 p-4 ring-1 ring-inset ring-sky-100">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-brand-600">
            <Sparkles size={17} aria-hidden /> {t('AI analysis')}
          </h3>
          {ai?.photo_matches_report === true ? (
            <span className="flex items-center gap-1.5 text-xs font-semibold text-found">
              <CircleCheck size={15} aria-hidden /> {t('The photo matches the description')}
            </span>
          ) : r.ai_status !== 'done' ? (
            <Badge value={r.ai_status} />
          ) : null}
        </div>
        {ai ? (
          <div className="space-y-3 text-sm">
            {aiChips.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {aiChips.map(([k, v]) => (
                  <span key={k} className="chip border-white">
                    {k}: <span className="font-semibold text-ink">{v}</span>
                  </span>
                ))}
              </div>
            )}
            <p className="leading-relaxed text-slate-800" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
              {lang === 'ar' ? ai.summary_ar : ai.summary_en}
            </p>
            {ai.distinguishing_marks?.length ? <p className="text-slate-600">{t('Marks: {marks}', { marks: ai.distinguishing_marks.join('؛ ') })}</p> : null}
            {keywords.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {keywords.map((k, i) => (
                  <span key={`${k}-${i}`} className="rounded-full bg-white/80 px-2 py-0.5 text-xs text-sky-900">
                    #{k}
                  </span>
                ))}
              </div>
            )}
            {ai.photo_matches_report === false && (
              <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 font-medium text-amber-800">
                <ImageOff size={16} className="mt-0.5 shrink-0" aria-hidden />
                <div>
                  {t('The photo does not seem to show the reported item — check it before approving.')}
                  {ai.photo_issue && <div className="mt-1 font-normal text-amber-700">{ai.photo_issue}</div>}
                </div>
              </div>
            )}
            {ai.contains_sensitive_document && (
              <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-3 font-medium text-red-700">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
                {t('⚠ The photo may show a sensitive document — consider rejecting or asking the user to re-upload.').replace(/^⚠\s*/, '')}
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-slate-600">{r.ai_error ?? t('Not analysed yet.')}</p>
        )}
        {compact && (
          <button className="btn-ghost btn-sm mt-3" disabled={busy} onClick={review.rematch}>
            <RefreshCw size={14} className={busy ? 'animate-spin' : ''} aria-hidden /> {t('Re-run analysis & matching')}
          </button>
        )}
      </section>

      {r.matches.length > 0 && (
        <Section title={t('Proposed matches')}>
          <ul className="space-y-2">
            {r.matches.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-white/50 p-3 text-sm">
                <ScoreBar score={Number(m.score)} />
                <Badge value={m.status} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {r.flags.length > 0 && (
        <Section title={t('User flags')} icon={<Flag size={13} className="text-red-500" aria-hidden />}>
          <ul className="divide-y divide-line rounded-2xl border border-line bg-white/50">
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
        <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50/70 p-3 text-sm text-red-700">
          <X size={16} className="mt-0.5 shrink-0" aria-hidden />
          {t('Rejection reason: {reason}', { reason: r.rejection_reason })}
        </div>
      )}
    </div>
  );
}

function DecisionButtons({ review, onDeleted }: { review: Review; onDeleted?: () => void }) {
  const { t } = useLang();
  const { busy } = review;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {review.canApprove && (
        <button className="btn-success btn-lg" disabled={busy} onClick={review.approve}>
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Check size={16} aria-hidden />} {t('Approve & publish')}
        </button>
      )}
      {review.canReject && (
        <button className="btn-danger-ghost btn-lg" disabled={busy} onClick={review.reject}>
          <X size={16} aria-hidden /> {t('Reject')}
        </button>
      )}
      <span className="flex-1" />
      <button className="btn-danger-ghost btn-icon h-11 w-11 border-transparent bg-red-50" disabled={busy} onClick={() => review.remove(onDeleted)} aria-label={t('Delete')} title={t('Delete')}>
        <Trash2 size={16} aria-hidden />
      </button>
    </div>
  );
}

/** Inline review panel next to the queue (wide screens), with A / R shortcuts. */
function ReportPanel({ id, onChanged, onDecided }: { id: string; onChanged: () => void; onDecided: () => void }) {
  const review = useReview(id, { changed: onChanged, decided: onDecided });
  const { t } = useLang();
  const { r, busy } = review;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey || busy) return;
      if ((e.key === 'a' || e.key === 'A') && review.canApprove) void review.approve();
      else if ((e.key === 'r' || e.key === 'R') && review.canReject) {
        e.preventDefault();
        void review.reject();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [review, busy]);

  return (
    <section className="card flex max-h-[calc(100vh-130px)] flex-col overflow-hidden" aria-label={r?.title ?? t('Report')}>
      <div className="scroll-thin flex-1 overflow-y-auto p-5">
        <ErrorBox error={review.error ?? review.actionError} onRetry={review.error ? review.reload : undefined} />
        {!r && review.loading && <ReviewSkeleton />}
        <ReportBody review={review} />
      </div>
      {r && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line bg-white/30 px-5 py-4">
          <div className="min-w-0 flex-1">
            <DecisionButtons review={review} />
          </div>
          <button className="btn-ghost btn-lg order-last sm:order-none" disabled={busy} onClick={review.rematch}>
            <RefreshCw size={15} className={busy ? 'animate-spin' : ''} aria-hidden /> {t('Re-run analysis & matching')}
          </button>
        </div>
      )}
    </section>
  );
}

/** Report review in a side drawer. Used by the Map page and by the Reports page on narrow screens. */
export function ReportDrawer({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const review = useReview(id, { changed: onChanged });
  const { t } = useLang();
  const { r } = review;

  return (
    <Drawer
      open={Boolean(id)}
      onClose={onClose}
      title={r ? r.title : t('Report')}
      subtitle={
        r ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge value={r.type} />
            <Badge value={r.status} />
          </div>
        ) : undefined
      }
      footer={r ? <DecisionButtons review={review} onDeleted={onClose} /> : undefined}
    >
      <ErrorBox error={review.error ?? review.actionError} onRetry={review.error ? review.reload : undefined} />
      {!r && review.loading && <ReviewSkeleton />}
      <ReportBody review={review} compact />
    </Drawer>
  );
}
