import { MapPin } from 'lucide-react';
import { useLang } from '../lib/i18n';

export function BrandMark({ size = 44 }: { size?: number }) {
  return (
    <div className="grid shrink-0 place-items-center bg-brand-500 text-white" style={{ width: size, height: size, borderRadius: Math.round(size * 0.3) }}>
      <MapPin size={Math.round(size * 0.52)} aria-hidden />
    </div>
  );
}

/** Language switch showing the other language's short name. */
export function LangPill() {
  const { lang, toggle } = useLang();
  const label = lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية';
  return (
    <button type="button" className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-xl bg-slate-100 text-sm font-bold text-ink transition hover:bg-slate-200/70" onClick={toggle} title={label} aria-label={label}>
      {lang === 'ar' ? 'EN' : 'ع'}
    </button>
  );
}
