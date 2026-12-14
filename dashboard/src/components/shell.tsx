import { useId, useLayoutEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import { useLang } from '../lib/i18n';

export function BrandMark({ size = 44 }: { size?: number }) {
  return (
    <div className="glass-brand grid shrink-0 place-items-center text-white" style={{ width: size, height: size, borderRadius: Math.round(size * 0.3) }}>
      <MapPin size={Math.round(size * 0.52)} aria-hidden />
    </div>
  );
}

/** Language switch showing the other language's short name. */
export function LangPill() {
  const { lang, toggle } = useLang();
  const label = lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية';
  return (
    <button type="button" className="grid h-11 w-11 shrink-0 cursor-pointer glass-btn place-items-center rounded-full text-sm font-bold text-ink transition hover:bg-white/90" onClick={toggle} title={label} aria-label={label}>
      {lang === 'ar' ? 'EN' : 'ع'}
    </button>
  );
}

// Only Chromium can bend the backdrop with an SVG filter; other browsers keep the plain blur.
const CAN_REFRACT = typeof navigator !== 'undefined' && /Chrome\//.test(navigator.userAgent);

/** How far each pixel of a w × h capsule is pushed: nothing in the middle, strongly at the rim. */
function lensMap(w: number, h: number) {
  const r = h / 2;
  const edge = 7;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="x" x1="1" x2="0"><stop stop-color="#000"/><stop offset="1" stop-color="red"/></linearGradient><linearGradient id="y" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#000"/><stop offset="1" stop-color="#00f"/></linearGradient></defs><rect width="${w}" height="${h}"/><rect width="${w}" height="${h}" rx="${r}" fill="url(#x)"/><rect width="${w}" height="${h}" rx="${r}" fill="url(#y)" style="mix-blend-mode:difference"/><rect x="${edge}" y="${edge}" width="${w - edge * 2}" height="${h - edge * 2}" rx="${r - edge}" fill="rgb(128 128 128 / .95)" style="filter:blur(6px)"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Glass layer for a bar that content scrolls under: what passes behind bends at its edges. */
export function GlassLens() {
  const id = `lens${useId().replace(/[^a-z0-9]/gi, '')}`;
  const el = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number] | null>(null);
  useLayoutEffect(() => {
    if (!CAN_REFRACT || !el.current) return;
    const watch = new ResizeObserver(([e]) => setSize([Math.round(e.contentRect.width), Math.round(e.contentRect.height)]));
    watch.observe(el.current);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={el} className="glass glass-lens absolute inset-0 -z-10 rounded-full" style={size ? { backdropFilter: `url(#${id}) blur(5px) saturate(1.7)` } : undefined} aria-hidden>
      {size && (
        <svg className="absolute h-0 w-0">
          <filter id={id} x="0" y="0" width={size[0]} height={size[1]} filterUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feImage href={lensMap(...size)} x="0" y="0" width={size[0]} height={size[1]} result="map" preserveAspectRatio="none" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale={-70} xChannelSelector="R" yChannelSelector="B" />
          </filter>
        </svg>
      )}
    </div>
  );
}
