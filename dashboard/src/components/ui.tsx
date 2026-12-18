import { useEffect, useRef, type ReactNode } from 'react';
import {
  AlertTriangle,
  Backpack,
  Banknote,
  EyeOff,
  Glasses,
  IdCard,
  Inbox,
  KeyRound,
  Laptop,
  Loader2,
  Package,
  PawPrint,
  RefreshCw,
  Search,
  Shirt,
  Smartphone,
  UserRound,
  Wallet,
  Watch,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useLang, valueLabel } from '../lib/i18n';
import { CountUp } from './CountUp';

// ---------- Status badges ----------
type Tone = 'amber' | 'green' | 'red' | 'violet' | 'sky' | 'slate' | 'orange' | 'teal' | 'brand';

const TONE_CLASS: Record<Tone, { box: string; dot: string }> = {
  amber: { box: 'bg-amber-50 text-amber-700 ring-amber-500/45', dot: 'bg-amber-500' },
  green: { box: 'bg-green-50 text-green-700 ring-green-700/20', dot: 'bg-green-700' },
  red: { box: 'bg-red-50 text-red-700 ring-red-700/20', dot: 'bg-red-700' },
  violet: { box: 'bg-violet-50 text-violet-700 ring-violet-700/20', dot: 'bg-violet-700' },
  sky: { box: 'bg-brand-50 text-brand-500 ring-brand-500/20', dot: 'bg-brand-500' },
  slate: { box: 'bg-slate-50 text-slate-600 ring-slate-600/20', dot: 'bg-slate-600' },
  orange: { box: 'bg-orange-50 text-lost ring-lost/20', dot: 'bg-lost' },
  teal: { box: 'bg-teal-50 text-found ring-found/20', dot: 'bg-found' },
  brand: { box: 'bg-brand-50 text-brand-500 ring-brand-500/20', dot: 'bg-brand-500' },
};

const STATUS_TONE: Record<string, Tone> = {
  pending: 'amber',
  approved: 'green',
  rejected: 'red',
  matched: 'violet',
  returned: 'sky',
  closed: 'slate',
  lost: 'orange',
  found: 'teal',
  done: 'green',
  failed: 'red',
  skipped: 'slate',
  suggested: 'amber',
  confirmed: 'green',
  dismissed: 'slate',
  open: 'red',
  resolved: 'green',
  cancelled: 'slate',
  admin: 'brand',
  manager: 'brand',
  moderator: 'teal',
  user: 'slate',
  blocked: 'red',
  active: 'sky',
};

export function Badge({ value, children, dot = true }: { value: string; children?: ReactNode; dot?: boolean }) {
  useLang(); // re-render on language change
  const tone = TONE_CLASS[STATUS_TONE[value] ?? 'slate'];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${tone.box}`}>
      {dot && !children && <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} aria-hidden />}
      {children ?? valueLabel(value)}
    </span>
  );
}

// ---------- Page header ----------
export function PageHeader({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    // As tall as the tallest control, so the title sits at the same height on every page.
    <div className="mb-5 flex min-h-12 flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <h1 className="min-w-0 text-[28px] font-bold leading-tight text-ink md:text-4xl">{title}</h1>
      {actions && <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** One card holding four numbers with thin lines between them: side by side from lg up, two by two below. */
export function StatStrip({ children }: { children: ReactNode }) {
  return <div className="card mb-4 grid grid-cols-2 px-2 py-3 lg:grid-cols-4 lg:px-0 lg:py-6">{children}</div>;
}

/** A number in the strip: the name on top, then the number as the first thing the eye lands on. */
export function Stat({ value, label, hint }: { value: ReactNode; label: string; hint?: ReactNode }) {
  return (
    <div className="border-slate-400/35 px-3 py-4 text-center even:border-s nth-[n+3]:border-t lg:px-5 lg:py-0 lg:nth-[n+2]:border-s lg:nth-[n+3]:border-t-0">
      <div className="text-sm font-medium leading-snug text-slate-600 sm:text-[15px]">{label}</div>
      <div className="mt-3 font-number text-5xl font-medium leading-none tracking-[-0.02em] text-brand-500 sm:text-[58px]">{typeof value === 'number' ? <CountUp value={value} /> : value}</div>
      {hint && <div className="mt-2 text-xs leading-snug text-slate-500">{hint}</div>}
    </div>
  );
}

// ---------- Feedback states ----------
/** notice: nothing broke, the situation changed (a report edited meanwhile, already decided…). */
export function ErrorBox({ error, onRetry, notice = false }: { error: string | null; onRetry?: () => void; notice?: boolean }) {
  const { t } = useLang();
  if (!error) return null;
  return (
    <div role="alert" className={`mb-4 flex animate-fade-in items-start gap-3 rounded-xl border px-4 py-3 text-sm ${notice ? 'border-amber-200 bg-amber-50/90 text-amber-900' : 'border-red-200 bg-red-50/80 text-red-800'}`}>
      <AlertTriangle size={18} className={`mt-0.5 shrink-0 ${notice ? 'text-amber-600' : 'text-red-600'}`} aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="font-semibold">{t(notice ? 'Look again' : 'Something went wrong')}</div>
        <div className={`break-words ${notice ? 'text-amber-800' : 'text-red-700'}`}>{error}</div>
      </div>
      {onRetry && (
        <button className="btn-danger-ghost btn-sm shrink-0" onClick={onRetry}>
          <RefreshCw size={14} aria-hidden /> {t('Retry')}
        </button>
      )}
    </div>
  );
}

export function Empty({ children, icon: Icon = Inbox, hint }: { children: ReactNode; icon?: LucideIcon; hint?: ReactNode }) {
  return (
    <div className="flex animate-fade-in flex-col items-center justify-center px-6 py-14 text-center">
      <div className="relative mb-4">
        <div className="absolute inset-0 scale-150 rounded-full bg-brand-100/50 blur-xl" aria-hidden />
        <div className="relative grid h-14 w-14 place-items-center glass-btn rounded-2xl text-slate-400">
          <Icon size={24} aria-hidden />
        </div>
      </div>
      <div className="text-[15px] font-semibold text-slate-700">{children}</div>
      {hint && <div className="mt-1 max-w-sm text-sm text-slate-500">{hint}</div>}
    </div>
  );
}

// ---------- Skeletons ----------
export function TableSkeleton({ cols, rows = 6 }: { cols: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, r) => (
        <tr key={r} aria-hidden>
          {Array.from({ length: cols }, (_, c) => (
            <td key={c} className="td">
              {c === 0 ? (
                <div className="flex items-center gap-3">
                  <div className="skeleton h-10 w-10 rounded-lg" />
                  <div className="space-y-1.5">
                    <div className="skeleton h-3.5 w-32" />
                    <div className="skeleton h-3 w-20" />
                  </div>
                </div>
              ) : (
                <div className="skeleton h-3.5" style={{ width: `${50 + ((r * 7 + c * 13) % 40)}%` }} />
              )}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

/**
 * The end of a list that has more rows: loads them when it comes into view, and says how many are
 * on the screen. After a failure it waits for a press instead of asking again and again.
 */
export function MoreRows({ shown, total, loading, failed, onMore }: { shown: number; total: number; loading: boolean; failed: boolean; onMore: () => void }) {
  const { t } = useLang();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!end.current || loading || failed) return;
    const seen = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && onMore(), { rootMargin: '300px' });
    seen.observe(end.current);
    return () => seen.disconnect();
  }, [loading, failed, onMore, shown]);
  return (
    <div ref={end} className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 py-2 text-xs text-slate-500" role="status">
      <span className="tabular-nums">{failed ? t('Could not load more.') : t('Showing {n} of {total}', { n: shown, total })}</span>
      <button type="button" className="btn-ghost min-h-11" disabled={loading} onClick={onMore}>
        {loading && <Loader2 size={14} className="animate-spin" aria-hidden />}
        {t(loading ? 'Loading…' : failed ? 'Try again' : 'Show more')}
      </button>
    </div>
  );
}

export function CardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card flex gap-4 p-4" aria-hidden>
          <div className="skeleton h-16 w-16 shrink-0 rounded-xl" />
          <div className="flex-1 space-y-2 py-1">
            <div className="skeleton h-4 w-1/3" />
            <div className="skeleton h-3 w-2/3" />
            <div className="skeleton h-3 w-1/2" />
          </div>
        </div>
      ))}
    </>
  );
}

// ---------- Small building blocks ----------
export function ScoreBar({ score }: { score: number }) {
  const s = Math.round(score);
  return (
    <div className="flex items-center gap-2.5" dir="ltr">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-500/10 ring-1 ring-inset ring-slate-200/60">
        <div className="h-full rounded-full bg-brand-500 transition-[width] duration-500" style={{ width: `${Math.min(100, s)}%` }} />
      </div>
      <span className="text-sm font-semibold tabular-nums text-brand-500">{s}%</span>
    </div>
  );
}

/** Person marker: the same black user icon for everyone. */
export function Avatar({ size = 'md' }: { size?: 'sm' | 'md' }) {
  return (
    <div className={`grid shrink-0 place-items-center rounded-full bg-slate-200/70 text-black ${size === 'sm' ? 'h-8 w-8' : 'h-9 w-9'}`} aria-hidden>
      <UserRound size={size === 'sm' ? 15 : 17} />
    </div>
  );
}

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  wallet: Wallet,
  phone: Smartphone,
  electronics: Laptop,
  keys: KeyRound,
  bag: Backpack,
  documents: IdCard,
  cash: Banknote,
  jewelry: Watch,
  clothing: Shirt,
  glasses: Glasses,
  pet: PawPrint,
  other: Package,
};

export const categoryIcon = (slug: string): LucideIcon => CATEGORY_ICONS[slug] ?? Package;

/** Report photo, or the category icon on a lost (orange) / found (teal) tile when there is none. */
export function Thumb({ src, className = 'h-11 w-11', category, type, hidden }: { src?: string; className?: string; category?: string; type?: 'lost' | 'found'; hidden?: boolean }) {
  // hidden: the photo may show personal data, so even here it is only a blur.
  if (src && hidden)
    return (
      <span className={`${className} relative block shrink-0 overflow-hidden rounded-2xl ring-1 ring-black/5`}>
        <img src={src} alt="" loading="lazy" className="h-full w-full scale-125 object-cover blur-md" />
        <span className="absolute inset-0 grid place-items-center bg-white/30 text-red-700">
          <EyeOff size={16} aria-hidden />
        </span>
      </span>
    );
  if (src) return <img src={src} alt="" loading="lazy" className={`${className} shrink-0 rounded-2xl object-cover ring-1 ring-black/5`} />;
  const Icon = (category && CATEGORY_ICONS[category]) || (category ? Package : Inbox);
  const tone =
    type === 'lost'
      ? 'bg-gradient-to-br from-orange-100 to-orange-200/80 text-lost'
      : type === 'found'
        ? 'bg-gradient-to-br from-teal-50 to-teal-100 text-found'
        : 'bg-gradient-to-br from-slate-100 to-slate-200/70 text-slate-400';
  return (
    <div className={`${className} grid shrink-0 place-items-center rounded-2xl ${tone}`}>
      <Icon size={18} aria-hidden />
    </div>
  );
}

/** Coloured type word ("Lost" / "Found") used in compact rows. */
export function TypeText({ type }: { type: 'lost' | 'found' }) {
  return <span className={`text-xs font-semibold ${type === 'lost' ? 'text-lost' : 'text-found'}`}>{valueLabel(type)}</span>;
}

/** Search box with icon and clear button; submits on Enter. */
export function SearchInput({ value, onChange, onSubmit, placeholder, className = 'w-full sm:w-72' }: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: (v: string) => void;
  placeholder: string;
  className?: string;
}) {
  const { t } = useLang();
  return (
    <form
      role="search"
      className={`relative ${className}`}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(value.trim());
      }}
    >
      <Search size={16} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
      <input className="input min-h-11 rounded-full ps-10 pe-9" type="search" placeholder={placeholder} aria-label={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      {value && (
        <button
          type="button"
          className="absolute end-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          aria-label={t('Clear search')}
          onClick={() => {
            onChange('');
            onSubmit('');
          }}
        >
          <X size={14} aria-hidden />
        </button>
      )}
    </form>
  );
}

/** Segmented control (tabs-like filter). */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string; count?: number; tone?: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="scroll-thin flex max-w-full gap-0.5 glass-card overflow-x-auto rounded-full p-1">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={`flex min-h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm transition-colors duration-150 ${
              active ? 'glass-tint bg-brand-500 font-semibold text-white' : `hover:bg-white/70 hover:text-ink ${o.tone ?? 'text-slate-600'}`
            }`}
          >
            {o.label}
            {o.count != null && <span className={`rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${active ? 'bg-white/20 text-white' : 'bg-slate-500/10 text-slate-500'}`}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export interface FilterChip {
  key: string;
  label: string;
  active: boolean;
  onClick: () => void;
  count?: number;
  /** Classes when off / on, and the colour of the dot in front. */
  idle?: string;
  on?: string;
  dot?: string;
}

/**
 * One row for two filters that work together: the main one in a pressed-in capsule of its own,
 * the other as plain chips after it.
 */
export function FilterBar({ label, leadLabel, lead, rest, className = '' }: { label: string; leadLabel: string; lead: FilterChip[]; rest: FilterChip[]; className?: string }) {
  const row = useRef<HTMLDivElement>(null);
  // On phones the row scrolls sideways: bring the active filter to the middle, again once the numbers have arrived.
  const shape = [...lead, ...rest].map((f) => `${f.active}${f.count ?? ''}`).join();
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
  }, [shape]);

  const chip = (f: FilterChip) => (
    <button
      key={f.key}
      type="button"
      aria-pressed={f.active}
      onClick={f.onClick}
      className={`flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-sm transition-colors duration-150 sm:px-3 min-[1400px]:px-4 ${f.active ? `glass-tint font-semibold text-white ${f.on ?? 'bg-brand-500'}` : `hover:bg-white/70 ${f.idle ?? 'text-slate-600'}`}`}
    >
      {f.dot && <span className={`h-2 w-2 shrink-0 rounded-full ${f.active ? 'bg-white' : f.dot}`} aria-hidden />}
      {f.label}
      {f.count != null && <span className={`rounded-full px-1.5 text-[11px] font-semibold tabular-nums ${f.active ? 'bg-white/20 text-white' : 'bg-slate-500/10 text-slate-500'}`}>{f.count}</span>}
    </button>
  );

  return (
    <div ref={row} role="group" aria-label={label} className={`glass-card flex max-w-full items-center gap-0.5 overflow-x-auto rounded-[28px] p-1 [scrollbar-width:none] sm:flex-wrap ${className}`}>
      <div role="group" aria-label={leadLabel} className="glass-well me-1 flex shrink-0 gap-0.5 rounded-full p-1 sm:me-2">
        {lead.map(chip)}
      </div>
      {rest.map(chip)}
    </div>
  );
}

/** Key / value row used in detail panels. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-0.5 truncate text-sm font-medium text-ink">{children}</dd>
    </div>
  );
}

/** Tinted fact tile (icon + label + value) used in the report review panel. */
export function Fact({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 glass-well rounded-2xl px-3.5 py-3">
      <dt className="flex items-center gap-1.5 text-xs text-slate-500">
        <Icon size={13} aria-hidden /> {label}
      </dt>
      <dd className="mt-1 truncate text-sm font-semibold text-ink">{children}</dd>
    </div>
  );
}

// ---------- Drawer ----------
export function Drawer({ open, onClose, title, subtitle, children, footer }: { open: boolean; onClose: () => void; title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const { t } = useLang();
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[1000] flex justify-end">
      <div className="absolute inset-0 animate-fade-in bg-slate-900/40 backdrop-blur-[2px]" onClick={onClose} aria-hidden />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="relative flex h-full w-full max-w-2xl animate-slide-in-end glass-thick flex-col overflow-hidden outline-none sm:my-3 sm:me-3 sm:h-[calc(100%-1.5rem)] sm:rounded-[28px]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-ink">{title}</h2>
            {subtitle && <div className="mt-1">{subtitle}</div>}
          </div>
          <button className="btn-subtle btn-icon -me-2" onClick={onClose} aria-label={t('Close')}>
            <X size={18} aria-hidden />
          </button>
        </div>
        <div className="scroll-thin flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="border-t border-line bg-white/40 px-6 py-4">{footer}</div>}
      </div>
    </div>
  );
}
