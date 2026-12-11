import { Languages, ScanSearch } from 'lucide-react';
import { useLang } from '../lib/i18n';

/** Soft colour mesh behind every glass surface. */
export function Backdrop() {
  return <div className="app-backdrop pointer-events-none fixed inset-0 -z-10" aria-hidden />;
}

export function BrandMark({ size = 44 }: { size?: number }) {
  return (
    <div
      className="grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-400 to-brand-500 text-white shadow-lg shadow-brand-500/30"
      style={{ width: size, height: size }}
    >
      <ScanSearch size={Math.round(size * 0.48)} aria-hidden />
    </div>
  );
}

/** Language switch showing the other language's short name. */
export function LangPill() {
  const { lang, toggle } = useLang();
  const label = lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية';
  return (
    <button
      type="button"
      className="flex h-11 cursor-pointer items-center gap-1.5 rounded-full border border-white/80 bg-white/75 px-3.5 text-sm font-semibold text-ink shadow-card transition hover:bg-white"
      onClick={toggle}
      title={label}
      aria-label={label}
    >
      {lang === 'ar' ? 'EN' : 'ع'}
      <Languages size={16} aria-hidden />
    </button>
  );
}
