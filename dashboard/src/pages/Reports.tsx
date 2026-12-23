import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronLeft,
  CircleCheck,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Flag,
  ImageOff,
  Loader2,
  Lock,
  MapPin,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { aiTexts, api, ApiError, type Report } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtAgo, fmtDate, fmtDateTime, refreshLive, useApi, useLive, useMediaQuery, usePages } from '../lib/hooks';
import { Badge, CardSkeleton, Drawer, Empty, ErrorBox, Fact, FilterBar, MoreRows, PageHeader, ScoreBar, Thumb, TypeText } from '../components/ui';
import { useDialog } from '../components/dialog';
import { categoryName, cityName, colorName, useLang, valueLabel } from '../lib/i18n';

const STATUSES = ['pending', 'matched', 'returned', 'approved', 'rejected', 'closed'];

/** A type and a status can be on together (lost + pending); pressing an active one again takes it off. */
function FilterRow({ type, status, countOf, onChange }: { type: string; status: string; countOf: (v: string) => number | undefined; onChange: (type: string, status: string) => void }) {
  const { t } = useLang();
  const pickType = (v: string) => onChange(type === v ? '' : v, status);
  return (
    <FilterBar
      className="mb-4"
      label={t('Filter reports')}
      leadLabel={t('Type')}
      lead={[
        { key: 'all', label: t('All'), active: !type && status === 'all', onClick: () => onChange('', 'all'), count: countOf('all'), idle: 'font-bold text-ink' },
        { key: 'lost', label: t('Lost'), active: type === 'lost', onClick: () => pickType('lost'), count: countOf('lost'), idle: 'font-bold text-lost', on: 'bg-lost', dot: 'bg-lost' },
        { key: 'found', label: t('Found'), active: type === 'found', onClick: () => pickType('found'), count: countOf('found'), idle: 'font-bold text-found', on: 'bg-found', dot: 'bg-found' },
      ]}
      rest={STATUSES.map((v) => ({ key: v, label: valueLabel(v), active: status === v, onClick: () => onChange(type, status === v ? 'all' : v), count: countOf(v) }))}
    />
  );
}

interface ReportDetail extends Report {
  /** The manager or moderator who approved it; null when nobody is on record. */
  approved_by?: string | null;
  rejection_reason: string | null;
  ai_error: string | null;
  /** Why it may not be deleted: it records a returned item, or it has a chat. */
  delete_block?: 'returned' | 'chat' | null;
  /** Accepted requests with a chat still open. */
  open_chats?: number;
  flags: { id: string; reason: string; status: string; created_at: string }[];
  matches: { id: string; lost_report_id: string; found_report_id: string; score: number; ai_score: number | null; reasons: string; status: string; other?: Report | null }[];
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
  const photos = params.get('photos') === 'hidden' ? 'hidden' : '';
  const [selected, setSelected] = useState<string | null>(params.get('id'));
  const wide = useMediaQuery('(min-width: 1280px)');
  const { t, lang } = useLang();

  // The review queue starts with whoever has waited longest; every other list with the newest.
  const qs = new URLSearchParams({ ...(photos && { photos }), ...(status === 'pending' && { sort: 'oldest' }), ...(status !== 'all' && { status }), ...(type && { type }), ...(q && { q }) });
  const { data, error, loading, reload, more, hasMore, loadingMore, moreFailed } = usePages<ListItem>(`/admin/reports?${qs}`);
  const live = useLive<{ counts: Record<string, Record<string, number>>; newest: string }>(`/admin/reports/counts${q ? `?${new URLSearchParams({ q })}` : ''}`, 5000);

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
      // Close to the end with the keyboard: the next ones are ready when they are reached.
      if (step > 0 && index + step >= items.length - 5) void more();
    },
    [items, index, more],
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

  const changed = () => {
    void reload();
    refreshLive();
  };

  /** After approve / reject / delete the report usually leaves this tab: go on to the next one. */
  const decided = () => {
    const next = items[index + 1] ?? items[index - 1];
    setSelected(next ? next.id : null);
    changed();
  };

  // A report arrived, left or changed status somewhere else: bring the list up to date as well.
  const seen = live && JSON.stringify(live);
  const last = useRef<{ q: string; seen: string } | null>(null);
  useEffect(() => {
    if (!seen) return;
    const changed = last.current?.q === q && last.current.seen !== seen;
    last.current = { q, seen };
    if (!changed) return;
    // Stay on the report being read: a new one on top must not take its place under the buttons.
    setSelected((id) => id ?? current);
    void reload();
    refreshLive(); // the number in the side menu
  }, [seen, q, current, reload]);

  /** The number on a filter is what pressing it lists, together with the other filter that is on. */
  const countOf = (v: string) => {
    if (!live) return undefined;
    const isType = v === 'lost' || v === 'found';
    const wantType = isType ? v : v === 'all' ? '' : type;
    const wantStatus = isType ? status : v;
    let n = 0;
    for (const [ty, byStatus] of Object.entries(live.counts)) {
      if (wantType && ty !== wantType) continue;
      for (const [st, count] of Object.entries(byStatus)) if (wantStatus === 'all' || st === wantStatus) n += count;
    }
    return n;
  };
  const filtered = Boolean(type || q);

  return (
    <>
      <PageHeader
        title={t('Reports')}
        actions={
          (q || photos) && (
            <div className="flex flex-wrap gap-2">
            {photos && (
              <button type="button" className="btn-ghost min-h-11" onClick={() => show({ photos: '' })} title={t('Clear')}>
                <EyeOff size={16} className="shrink-0 text-red-600" aria-hidden />
                <span>{t('Photos to check')}</span>
                <X size={16} className="shrink-0" aria-label={t('Clear')} />
              </button>
            )}
            {q && (
            <button type="button" className="btn-ghost min-h-11 max-w-full" onClick={() => show({ q: '' })} title={t('Clear search')}>
              <Search size={16} className="shrink-0 text-slate-500" aria-hidden />
              <span className="truncate">{t('Results for “{q}”', { q })}</span>
              <X size={16} className="shrink-0" aria-label={t('Clear search')} />
            </button>
            )}
            </div>
          )
        }
      />

      <FilterRow type={type} status={status} countOf={countOf} onChange={(ty, st) => show({ type: ty, status: st })} />

      <ErrorBox error={error} onRetry={reload} />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(320px,400px)_1fr]">
        {/* Queue */}
        <section className={`flex flex-col rounded-[32px] border border-white/60 bg-white/25 p-2 ${error && !data ? 'hidden' : ''}`} aria-label={t('Reports')}>
          <div className="scroll-thin space-y-2 overflow-y-auto p-0.5 xl:max-h-[calc(100vh-280px)] xl:min-h-[360px]">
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
                  <Thumb src={r.photo_urls[0]} hidden={r.photo_check === 'hidden'} category={r.category} type={r.type} className="h-14 w-14" />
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
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-700" title={aiTexts(r.ai_attributes, lang).photoIssue ?? t('The photo does not match the report')}>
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
            {hasMore && data && <MoreRows shown={items.length} total={data.total} loading={loading || loadingMore} failed={moreFailed} onMore={more} />}
            {loading && data && !hasMore && (
              <div className="flex items-center justify-center gap-2 py-2 text-xs text-slate-500">
                <Loader2 size={13} className="animate-spin" aria-hidden /> {t('Loading…')}
              </div>
            )}
          </div>
        </section>

        {/* Review panel (wide screens) */}
        {wide && (
          <div className="sticky top-[104px]">
            {current ? (
              <ReportPanel key={current} id={current} onChanged={changed} onDecided={decided} />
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

      {!wide && <ReportDrawer id={selected} onClose={() => setSelected(null)} onChanged={changed} onDecided={decided} />}
    </>
  );
}

// ---------- Review ----------

/** Loads one report and runs the review actions on it. */
function useReview(id: string | null, after: { changed: () => void; decided?: () => void }) {
  const { data: r, error, loading, reload } = useApi<ReportDetail>(id ? `/admin/reports/${id}` : null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  // 409: the report changed meanwhile; the answer says what to do, nothing broke.
  const [actionNotice, setActionNotice] = useState(false);
  const { t } = useLang();
  const dialog = useDialog();
  useEffect(() => setActionError(null), [id]);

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
      setActionNotice(e instanceof ApiError && e.status === 409);
      void reload(); // refused: the report is not what is on the screen any more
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
    actionNotice,
    // The server keeps the same rules (services/reportClose.ts).
    canApprove: !!ready && ['pending', 'rejected'].includes(ready.status),
    canReject: !!ready && !['rejected', 'returned'].includes(ready.status),
    canDelete: !!ready && ready.status !== 'returned' && !ready.delete_block,
    approve: () => ready && act(() => api(`/admin/reports/${ready.id}/review`, { method: 'POST', body: { decision: 'approve', seen: { title: ready.title, description: ready.description, color: ready.color, brand: ready.brand } } }), true),
    reject: async () => {
      if (!ready) return;
      const reason = await dialog.prompt({
        title: t('Reject this report?'),
        message: ready.open_chats ? t('It has an open chat. The chat will end, and the other person will be told.') : undefined,
        label: t('Reason for rejection'), minLength: 3, confirmLabel: t('Reject'), danger: true });
      if (reason) void act(() => api(`/admin/reports/${ready.id}/review`, { method: 'POST', body: { decision: 'reject', reason } }), true);
    },
    rematch: () => ready && act(() => api(`/admin/reports/${ready.id}/rematch`, { method: 'POST' })),
    /** One photo out: it may show personal data. The owner is told. */
    removePhoto: async (path: string) => {
      if (!ready) return;
      const ok = await dialog.confirm({
        title: t('Remove this photo from the report?'),
        message: t('The rest of the report stays. Its owner is told that a photo that may show personal data was removed.'),
        confirmLabel: t('Remove the photo'),
        danger: true,
      });
      if (ok) void act(() => api(`/admin/reports/${ready.id}/photos/remove`, { method: 'POST', body: { path } }));
    },
    /** The AI was wrong: the photos are shown to everyone again. */
    photosOk: () => ready && act(() => api(`/admin/reports/${ready.id}/photos/ok`, { method: 'POST' })),
    remove: async (then?: () => void) => {
      if (!ready) return;
      const ok = await dialog.confirm({
        title: t('Delete this report permanently? This cannot be undone.'),
        message: ready.status === 'rejected' ? t('Its photos and matches will be deleted too.') : t('Its photos and matches will be deleted too, and its owner will not be told. To only hide it, reject it instead.'),
        confirmLabel: t('Delete'), danger: true });
      if (ok) void act(() => api(`/reports/${ready.id}`, { method: 'DELETE' }), true).then(then);
    },
  };
}

type Review = ReturnType<typeof useReview>;

/**
 * The photos of the report being reviewed. A photo that may show personal data is blurred until the
 * moderator asks to see it; any photo can be removed on its own.
 */
function ReportPhotos({ review, compact }: { review: Review; compact: boolean }) {
  const { t } = useLang();
  const r = review.r!;
  const [seen, setSeen] = useState(false);
  const waiting = r.photo_check === 'hidden';
  const blur = waiting && !seen;
  const photos = r.photo_urls.map((url, i) => ({ url, path: r.photos?.[i] }));
  const photo = ({ url, path }: (typeof photos)[number], big: boolean) => (
    <div key={url} className={`group relative shrink-0 overflow-hidden ring-1 ring-black/5 ${big ? `rounded-[22px] ${compact ? 'aspect-video w-full' : 'aspect-square w-full md:w-48'}` : 'h-14 w-14 rounded-xl'}`}>
      {blur ? (
        <img src={url} alt="" className="h-full w-full scale-110 object-cover blur-xl" />
      ) : (
        <a href={url} target="_blank" rel="noreferrer" className="block h-full w-full">
          <img src={url} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
          {big && (
            <span className="absolute end-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-white/90 text-slate-700 opacity-0 shadow transition-opacity group-hover:opacity-100">
              <ExternalLink size={14} aria-hidden />
            </span>
          )}
        </a>
      )}
      {path && (
        <button
          type="button"
          className={`absolute grid place-items-center rounded-full bg-white/95 text-red-700 shadow ring-1 ring-red-200 hover:bg-red-50 ${big ? 'bottom-2 start-2 h-9 w-9' : 'bottom-0.5 start-0.5 h-6 w-6'}`}
          disabled={review.busy}
          onClick={() => void review.removePhoto(path)}
          title={t('Remove the photo')}
          aria-label={t('Remove the photo')}
        >
          <Trash2 size={big ? 15 : 12} aria-hidden />
        </button>
      )}
    </div>
  );
  return (
    <div className={`shrink-0 ${compact ? 'w-full' : 'w-full md:w-48'}`}>
      {photo(photos[0], true)}
      {photos.length > 1 && <div className="mt-2 flex flex-wrap gap-2">{photos.slice(1).map((p) => photo(p, false))}</div>}
      {waiting && (
        <div className="mt-2 space-y-2 rounded-2xl border border-red-200 bg-red-50 p-3 text-xs text-red-800" role="note">
          <p className="flex items-start gap-1.5 font-semibold">
            <EyeOff size={14} className="mt-0.5 shrink-0" aria-hidden />
            {t('May show personal data. Hidden from other people until you decide.')}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className="btn-ghost btn-sm bg-white" onClick={() => setSeen(!seen)}>
              {seen ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />} {t(seen ? 'Blur again' : 'Show the photos')}
            </button>
            <button type="button" className="btn-ghost btn-sm bg-white" disabled={review.busy} onClick={() => void review.photosOk()}>
              <Check size={14} aria-hidden /> {t('The photos are fine')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** The way from the chosen report through its matches: which report is shown, and how to go back. */
function useTrail(base: string | null) {
  const [trail, setTrail] = useState<{ base: string | null; steps: { id: string; from: string }[] }>({ base, steps: [] });
  const steps = trail.base === base ? trail.steps : []; // another report was chosen: start over
  const last = steps.at(-1);
  const back = () => setTrail({ base, steps: steps.slice(0, -1) });
  return {
    shown: last?.id ?? base,
    from: last?.from ?? null,
    back,
    open: (id: string, from: string) => {
      const before = steps.length > 1 ? steps[steps.length - 2].id : base;
      if (last && id === before) back();
      else setTrail({ base, steps: [...steps, { id, from }] });
    },
  };
}

function BackButton({ trail }: { trail: ReturnType<typeof useTrail> }) {
  const { t } = useLang();
  if (!trail.from) return null;
  return (
    <button type="button" className="btn-ghost mb-4 min-h-11 max-w-full text-brand-600" onClick={trail.back}>
      <ArrowRight size={16} className="shrink-0 ltr:rotate-180" aria-hidden />
      <span className="truncate">{t('Back to “{title}”', { title: trail.from })}</span>
    </button>
  );
}

/** The reports this one may be the same item as, best first; pressing one opens it. */
function MatchList({ matches, onOpen }: { matches: ReportDetail['matches']; onOpen: (id: string) => void }) {
  const { t } = useLang();
  const [all, setAll] = useState(false);
  const shown = all ? matches : matches.slice(0, 3);
  return (
    <section>
      <h3 className="mb-2.5 flex items-center gap-2 text-xs font-semibold text-slate-500">
        {t('Proposed matches')}
        <span className="rounded-full bg-slate-500/10 px-2 tabular-nums">{matches.length}</span>
      </h3>
      <ul className="space-y-2">
        {shown.map((m) => {
          const o = m.other;
          const score = (
            <span className="ms-auto flex shrink-0 items-center gap-3">
              <ScoreBar score={Number(m.score)} />
              <Badge value={m.status} />
              {o && <ChevronLeft size={17} className="shrink-0 text-slate-400 transition-colors group-hover:text-brand-500 ltr:rotate-180" aria-hidden />}
            </span>
          );
          // The two parts wrap on narrow screens: the score goes under the name.
          const row = 'flex w-full flex-wrap items-center gap-x-3 gap-y-2.5 rounded-[20px] border border-line bg-white/60 p-2.5 text-start';
          return (
            <li key={m.id}>
              {o ? (
                <button type="button" onClick={() => onOpen(o.id)} className={`group cursor-pointer transition hover:border-brand-500 hover:bg-white ${row}`}>
                  <span className="flex min-w-0 flex-[1_1_220px] items-center gap-3">
                    <Thumb src={o.photo_urls[0]} hidden={o.photo_check === 'hidden'} category={o.category} type={o.type} className="h-12 w-12" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-[15px] font-bold text-ink">{o.title}</span>
                        <TypeText type={o.type} />
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-slate-500">
                        {[o.address_text || cityName(o.city), fmtDate(o.event_date), o.owner.display_name ?? t('User')].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </span>
                  {score}
                </button>
              ) : (
                <div className={row}>
                  <span className="text-sm text-slate-400">{t('(deleted)')}</span>
                  {score}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {matches.length > shown.length && (
        <div className="mt-3 text-center">
          <button type="button" className="btn-ghost min-h-11 text-brand-600" onClick={() => setAll(true)}>
            {t('Show all ({n})', { n: matches.length })}
          </button>
        </div>
      )}
    </section>
  );
}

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
function ReportBody({ review, compact = false, onOpen }: { review: Review; compact?: boolean; onOpen: (id: string, from: string) => void }) {
  const { r, busy } = review;
  const { t, lang } = useLang();
  if (!r) return null;
  const ai = r.ai_attributes;
  const texts = aiTexts(ai, lang);
  const keywords = ai ? (lang === 'ar' ? (ai.keywords_ar ?? []) : (ai.keywords_en ?? [])) : [];
  const aiChips = ai
    ? ([
        [t('Item'), texts.item],
        [t('Colours'), ai.colors.map(colorName).join('، ')],
        [t('Brand'), ai.brand],
        [t('Model'), ai.model],
      ] as const).filter(([, v]) => v)
    : [];

  return (
    <div className="space-y-5">
      <div className={`flex flex-col gap-5 ${compact ? '' : 'md:flex-row'}`}>
        {r.photo_urls[0] ? (
          <ReportPhotos review={review} compact={compact} />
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
        </div>
      </div>

      {/* In two columns, a fifth box takes the whole last row instead of leaving a hole. */}
      <dl className={`grid grid-cols-2 gap-2 [&>:last-child:nth-child(odd)]:col-span-2 ${compact ? '' : r.approved_by ? 'lg:grid-cols-5 lg:[&>:last-child:nth-child(odd)]:col-span-1' : 'lg:grid-cols-4'}`}>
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
        {r.approved_by && (
          <Fact icon={CircleCheck} label={t('Approved by')}>
            {r.approved_by}
          </Fact>
        )}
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
              {texts.summary}
            </p>
            {texts.marks.length ? <p className="text-slate-600">{t('Marks: {marks}', { marks: texts.marks.join('؛ ') })}</p> : null}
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
                  {texts.photoIssue && <div className="mt-1 font-normal text-amber-700">{texts.photoIssue}</div>}
                </div>
              </div>
            )}
            {ai.contains_sensitive_document && r.photo_check !== 'hidden' && r.photo_urls.length > 0 && (
              <div className="flex items-start gap-2 rounded-2xl border border-red-200 bg-red-50 p-3 font-medium text-red-700">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
                {t('The AI saw what may be a sensitive document in a photo. Check the photos.')}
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

      {r.matches.length > 0 && <MatchList key={r.id} matches={r.matches} onOpen={(id) => onOpen(id, r.title)} />}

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
  const { isManager } = useAuth();
  const { busy, r } = review;
  const canDelete = review.canDelete && isManager;
  // Say why a button is missing or cannot be pressed.
  const note =
    r?.status === 'returned'
      ? t('The item went back to its owner, so the report stays on record as it is.')
      : r?.delete_block === 'chat'
        ? t('It has a chat, so it cannot be deleted. Rejecting hides it.')
        : r?.status === 'closed'
          ? t('This report is closed and cannot be published from here.')
          : r && !isManager
            ? t('Only a manager can delete a report.')
            : null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {review.canApprove && (
        <button className="btn-success btn-lg" disabled={busy} onClick={review.approve}>
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Check size={16} aria-hidden />} {t('Approve & publish')}
        </button>
      )}
      {/* Reject and delete keep their place; when the rules forbid one it is greyed out and cannot be pressed. */}
      <button className={`btn-danger-ghost btn-lg ${review.canReject ? '' : 'grayscale'}`} disabled={busy || !review.canReject} onClick={review.reject}>
        <X size={16} aria-hidden /> {t('Reject')}
      </button>
      {/* On phones the reason goes under the buttons. */}
      {note && (
        <span className="flex min-w-0 flex-[1_1_200px] items-center max-sm:order-last max-sm:basis-full gap-2 text-[13px] leading-snug text-slate-600">
          <Lock size={15} className="shrink-0 text-slate-400" aria-hidden /> {note}
        </span>
      )}
      <button className={`btn-danger-ghost btn-icon ms-auto h-11 w-11 border-transparent bg-red-50 ${canDelete ? '' : 'grayscale'}`} disabled={busy || !canDelete} onClick={() => review.remove(onDeleted)} aria-label={t('Delete')} title={t('Delete')}>
        <Trash2 size={16} aria-hidden />
      </button>
    </div>
  );
}

/** Inline review panel next to the queue (wide screens). */
function ReportPanel({ id, onChanged, onDecided }: { id: string; onChanged: () => void; onDecided: () => void }) {
  const trail = useTrail(id);
  // A decision on a match that was opened from here leads back to the report it came from.
  const decided = () => {
    if (!trail.from) return onDecided();
    trail.back();
    onChanged();
  };
  const review = useReview(trail.shown, { changed: onChanged, decided });
  const { t } = useLang();
  const { r, busy } = review;

  return (
    <section className="card flex max-h-[calc(100vh-130px)] flex-col overflow-hidden" aria-label={r?.title ?? t('Report')}>
      <div key={trail.shown} className="scroll-thin flex-1 overflow-y-auto p-5">
        <BackButton trail={trail} />
        <ErrorBox error={review.error ?? review.actionError} onRetry={review.error ? review.reload : undefined} notice={!review.error && review.actionNotice} />
        {!r && review.loading && <ReviewSkeleton />}
        <ReportBody review={review} onOpen={trail.open} />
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
export function ReportDrawer({ id, onClose, onChanged, onDecided }: { id: string | null; onClose: () => void; onChanged: () => void; onDecided?: () => void }) {
  const trail = useTrail(id);
  // As on wide screens: after approve, reject or delete, the next report of the queue (or back to the one a match was opened from).
  const decided = () => {
    if (trail.from) {
      trail.back();
      onChanged();
    } else if (onDecided) onDecided();
    else onChanged();
  };
  const review = useReview(trail.shown, { changed: onChanged, decided });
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
      footer={r ? <DecisionButtons review={review} onDeleted={trail.from ? trail.back : onDecided ? undefined : onClose} /> : undefined}
    >
      <BackButton trail={trail} />
      <ErrorBox error={review.error ?? review.actionError} onRetry={review.error ? review.reload : undefined} notice={!review.error && review.actionNotice} />
      {!r && review.loading && <ReviewSkeleton />}
      <ReportBody review={review} compact onOpen={trail.open} />
    </Drawer>
  );
}
