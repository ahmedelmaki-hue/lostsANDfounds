import { useEffect, useRef, type ReactNode } from 'react';
import { AlertTriangle, Inbox, RefreshCw, Search, X, type LucideIcon } from 'lucide-react';
import { useLang, valueLabel } from '../lib/i18n';

// ---------- Status badges ----------
type Tone = 'amber' | 'green' | 'red' | 'violet' | 'sky' | 'slate' | 'orange' | 'teal' | 'brand';

const TONE_CLASS: Record<Tone, { box: string; dot: string }> = {
  amber: { box: 'bg-amber-50 text-amber-800 ring-amber-200/80', dot: 'bg-amber-500' },
  green: { box: 'bg-emerald-50 text-emerald-800 ring-emerald-200/80', dot: 'bg-emerald-500' },
  red: { box: 'bg-red-50 text-red-800 ring-red-200/80', dot: 'bg-red-500' },
  violet: { box: 'bg-violet-50 text-violet-800 ring-violet-200/80', dot: 'bg-violet-500' },
  sky: { box: 'bg-sky-50 text-sky-800 ring-sky-200/80', dot: 'bg-sky-500' },
  slate: { box: 'bg-slate-100 text-slate-700 ring-slate-200', dot: 'bg-slate-400' },
  orange: { box: 'bg-orange-50 text-orange-800 ring-orange-200/80', dot: 'bg-lost' },
  teal: { box: 'bg-teal-50 text-teal-800 ring-teal-200/80', dot: 'bg-found' },
  brand: { box: 'bg-brand-50 text-brand-700 ring-brand-200/80', dot: 'bg-brand-500' },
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
  user: 'slate',
  blocked: 'red',
};

export function Badge({ value, children, dot = true }: { value: string; children?: ReactNode; dot?: boolean }) {
  useLang(); // re-render on language change
  const tone = TONE_CLASS[STATUS_TONE[value] ?? 'slate'];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${tone.box}`}>
      {dot && !children && <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} aria-hidden />}
      {children ?? valueLabel(value)}
    </span>
  );
}

// ---------- Page header ----------
export function PageHeader({ title, subtitle, actions, icon: Icon }: { title: string; subtitle?: ReactNode; actions?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="flex min-w-0 items-center gap-3.5">
        {Icon && (
          <div className="hidden h-11 w-11 shrink-0 place-items-center rounded-xl border border-line bg-white text-brand-500 shadow-card sm:grid">
            <Icon size={20} aria-hidden />
          </div>
        )}
        <div className="min-w-0">
          <h1 className="text-[22px] font-bold leading-tight tracking-tight text-ink md:text-2xl">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

// ---------- Feedback states ----------
export function ErrorBox({ error, onRetry }: { error: string | null; onRetry?: () => void }) {
  const { t } = useLang();
  if (!error) return null;
  return (
    <div role="alert" className="mb-4 flex animate-fade-in items-start gap-3 rounded-xl border border-red-200 bg-red-50/80 px-4 py-3 text-sm text-red-800">
      <AlertTriangle size={18} className="mt-0.5 shrink-0 text-red-600" aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="font-semibold">{t('Something went wrong')}</div>
        <div className="break-words text-red-700">{error}</div>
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
        <div className="relative grid h-14 w-14 place-items-center rounded-2xl border border-line bg-white text-slate-400 shadow-card">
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
  const color = s >= 80 ? 'bg-emerald-500' : s >= 60 ? 'bg-amber-500' : 'bg-slate-400';
  const text = s >= 80 ? 'text-emerald-700' : s >= 60 ? 'text-amber-700' : 'text-slate-600';
  return (
    <div className="flex items-center gap-2.5" dir="ltr">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100 ring-1 ring-inset ring-slate-200/60">
        <div className={`h-full rounded-full ${color} transition-[width] duration-500`} style={{ width: `${Math.min(100, s)}%` }} />
      </div>
      <span className={`text-sm font-semibold tabular-nums ${text}`}>{s}%</span>
    </div>
  );
}

export function Avatar({ name, size = 'md', className = '' }: { name: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const palette = ['bg-sky-100 text-sky-800', 'bg-violet-100 text-violet-800', 'bg-teal-100 text-teal-800', 'bg-amber-100 text-amber-800', 'bg-rose-100 text-rose-800', 'bg-indigo-100 text-indigo-800'];
  const hash = [...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 0);
  const dims = size === 'sm' ? 'h-8 w-8 text-xs' : size === 'lg' ? 'h-12 w-12 text-base' : 'h-9 w-9 text-sm';
  return (
    <div className={`grid shrink-0 place-items-center rounded-full font-semibold ${dims} ${palette[hash % palette.length]} ${className}`} aria-hidden>
      {(name.trim()[0] ?? '?').toUpperCase()}
    </div>
  );
}

export function Thumb({ src, className = 'h-11 w-11' }: { src?: string; className?: string }) {
  return src ? (
    <img src={src} alt="" loading="lazy" className={`${className} shrink-0 rounded-xl object-cover ring-1 ring-black/5`} />
  ) : (
    <div className={`${className} grid shrink-0 place-items-center rounded-xl bg-gradient-to-br from-slate-100 to-slate-200/70 text-slate-400`}>
      <Inbox size={16} aria-hidden />
    </div>
  );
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
      <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
      <input className="input ps-9 pe-9" type="search" placeholder={placeholder} aria-label={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      {value && (
        <button
          type="button"
          className="absolute end-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-600"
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
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string; count?: number }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="scroll-thin flex max-w-full gap-0.5 overflow-x-auto rounded-xl border border-line bg-slate-100/70 p-1">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={`flex min-h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm transition-all duration-150 ${
              active ? 'bg-white font-semibold text-ink shadow-card ring-1 ring-black/5' : 'text-slate-600 hover:bg-white/60 hover:text-ink'
            }`}
          >
            {o.label}
            {o.count != null && <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${active ? 'bg-brand-50 text-brand-700' : 'bg-slate-200/80 text-slate-600'}`}>{o.count}</span>}
          </button>
        );
      })}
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
        className="relative flex h-full w-full max-w-2xl animate-slide-in-end flex-col bg-white shadow-overlay outline-none"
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
        {footer && <div className="border-t border-line bg-slate-50/80 px-6 py-4">{footer}</div>}
      </div>
    </div>
  );
}
