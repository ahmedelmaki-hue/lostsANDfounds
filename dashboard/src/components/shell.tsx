import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useLang } from '../lib/i18n';

// The logo's shapes on a 256 x 256 canvas: the same ones as in the mobile app (mobile/lib/widgets/logo.dart).
const LEFT =
  'M123.5 10.11L123.5 41.18C110.92 42.19 98.62 47.43 88.9 56.91C67.15 78.12 66.28 112.8 86.94 135.08L123.5 174.5L123.5 197.89C110.29 197.27 97.79 193.92 86.56 188.4C80.96 186.02 74.44 187.26 70.1 191.6L70.1 191.6L38.91 222.79Q37.45 224.25 35.73 225.4Q34.01 226.55 32.1 227.34Q30.19 228.13 28.16 228.54Q26.13 228.94 24.06 228.94Q21.99 228.94 19.96 228.54Q17.93 228.13 16.02 227.34Q14.11 226.55 12.39 225.4Q10.67 224.25 9.21 222.79Q7.75 221.33 6.6 219.61Q5.45 217.89 4.66 215.98Q3.87 214.07 3.46 212.04Q3.06 210.01 3.06 207.94Q3.06 205.87 3.46 203.84Q3.87 201.81 4.66 199.9Q5.45 197.99 6.6 196.27Q7.75 194.55 9.21 193.09L40.4 161.9L40.4 161.9C44.74 157.56 45.98 151.04 43.6 145.44C37.45 132.94 34 118.87 34 104C34 53.59 73.67 12.45 123.5 10.11Z';
const RIGHT =
  'M132.5 197.89L132.5 174.5L169.06 135.08C189.72 112.8 188.85 78.12 167.1 56.91C157.38 47.43 145.08 42.19 132.5 41.18L132.5 10.11C182.33 12.45 222 53.59 222 104C222 118.87 218.55 132.94 212.4 145.44C210.02 151.04 211.26 157.56 215.6 161.9L215.6 161.9L246.79 193.09Q248.25 194.55 249.4 196.27Q250.55 197.99 251.34 199.9Q252.13 201.81 252.54 203.84Q252.94 205.87 252.94 207.94Q252.94 210.01 252.54 212.04Q252.13 214.07 251.34 215.98Q250.55 217.89 249.4 219.61Q248.25 221.33 246.79 222.79Q245.33 224.25 243.61 225.4Q241.89 226.55 239.98 227.34Q238.07 228.13 236.04 228.54Q234.01 228.94 231.94 228.94Q229.87 228.94 227.84 228.54Q225.81 228.13 223.9 227.34Q221.99 226.55 220.27 225.4Q218.55 224.25 217.09 222.79L185.9 191.6L185.9 191.6C181.56 187.26 175.04 186.02 169.44 188.4C158.21 193.92 145.71 197.27 132.5 197.89Z';
const BRAIN =
  'M123.5 58.64L123.5 84.2L116.16 84.2L111.41 79.45C111.53 78.99 111.6 78.5 111.6 78C111.6 74.91 109.09 72.4 106 72.4C102.91 72.4 100.4 74.91 100.4 78C100.4 81.09 102.91 83.6 106 83.6C106.5 83.6 106.99 83.53 107.45 83.41L113.02 88.98Q113.84 89.8 115 89.8L123.5 89.8L123.5 107.2L116.16 107.2L111.41 102.45C111.53 101.99 111.6 101.5 111.6 101C111.6 97.91 109.09 95.4 106 95.4C102.91 95.4 100.4 97.91 100.4 101C100.4 104.09 102.91 106.6 106 106.6C106.5 106.6 106.99 106.53 107.45 106.41L113.02 111.98Q113.84 112.8 115 112.8L123.5 112.8L123.5 133C120.86 135.77 117.13 137.5 113 137.5C104.99 137.5 98.5 131.01 98.5 123C98.5 122.81 98.5 122.62 98.51 122.42C91.2 121.68 85.5 115.51 85.5 108C85.5 103.87 87.23 100.14 90 97.5C87.23 94.86 85.5 91.13 85.5 87C85.5 78.99 91.99 72.5 100 72.5C100.02 72.5 100.05 72.5 100.07 72.5C100.03 72.01 100 71.51 100 71C100 62.72 106.72 56 115 56C118.16 56 121.08 56.97 123.5 58.64ZM156 71C156 71.51 155.97 72.01 155.93 72.5C155.95 72.5 155.98 72.5 156 72.5C164.01 72.5 170.5 78.99 170.5 87C170.5 91.13 168.77 94.86 166 97.5C168.77 100.14 170.5 103.87 170.5 108C170.5 115.51 164.8 121.68 157.49 122.42C157.5 122.62 157.5 122.81 157.5 123C157.5 131.01 151.01 137.5 143 137.5C138.87 137.5 135.14 135.77 132.5 133L132.5 112.8L141 112.8Q142.16 112.8 142.98 111.98L148.55 106.41C149.01 106.53 149.5 106.6 150 106.6C153.09 106.6 155.6 104.09 155.6 101C155.6 97.91 153.09 95.4 150 95.4C146.91 95.4 144.4 97.91 144.4 101C144.4 101.5 144.47 101.99 144.59 102.45L139.84 107.2L132.5 107.2L132.5 89.8L141 89.8Q142.16 89.8 142.98 88.98L148.55 83.41C149.01 83.53 149.5 83.6 150 83.6C153.09 83.6 155.6 81.09 155.6 78C155.6 74.91 153.09 72.4 150 72.4C146.91 72.4 144.4 74.91 144.4 78C144.4 78.5 144.47 78.99 144.59 79.45L139.84 84.2L132.5 84.2L132.5 58.64C134.92 56.97 137.84 56 141 56C149.28 56 156 62.72 156 71Z';
// Without the circuits, which only blur at small sizes.
const PLAIN_BRAIN =
  'M123.5 58.64L123.5 133C120.86 135.77 117.13 137.5 113 137.5C104.99 137.5 98.5 131.01 98.5 123C98.5 122.81 98.5 122.62 98.51 122.42C91.2 121.68 85.5 115.51 85.5 108C85.5 103.87 87.23 100.14 90 97.5C87.23 94.86 85.5 91.13 85.5 87C85.5 78.99 91.99 72.5 100 72.5C100.02 72.5 100.05 72.5 100.07 72.5C100.03 72.01 100 71.51 100 71C100 62.72 106.72 56 115 56C118.16 56 121.08 56.97 123.5 58.64ZM156 71C156 71.51 155.97 72.01 155.93 72.5C155.95 72.5 155.98 72.5 156 72.5C164.01 72.5 170.5 78.99 170.5 87C170.5 91.13 168.77 94.86 166 97.5C168.77 100.14 170.5 103.87 170.5 108C170.5 115.51 164.8 121.68 157.49 122.42C157.5 122.62 157.5 122.81 157.5 123C157.5 131.01 151.01 137.5 143 137.5C138.87 137.5 135.14 135.77 132.5 133L132.5 58.64C134.92 56.97 137.84 56 141 56C149.28 56 156 62.72 156 71Z';

/** The name in its two colours. Always left to right, also on the Arabic pages. */
export function BrandName({ className = '' }: { className?: string }) {
  return (
    <span dir="ltr" className={`font-bold ${className}`}>
      <span className="text-brand-500">Re</span>
      <span className="text-ink">Find</span>
    </span>
  );
}

export function BrandMark({ size = 44 }: { size?: number }) {
  const id = `mark${useId().replace(/[^a-z0-9]/gi, '')}`;
  const shade = (name: string, top: string, bottom: string, y1 = 10, y2 = 236) => (
    <linearGradient id={id + name} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={y1} y2={y2}>
      <stop stopColor={top} />
      <stop offset="1" stopColor={bottom} />
    </linearGradient>
  );
  return (
    <svg width={size} height={size} viewBox="0 0 256 256" className="shrink-0 drop-shadow-sm" aria-hidden>
      <defs>
        {shade('t', '#0A7CC0', '#063F63', 0, 256)}
        {shade('l', '#FFFFFF', '#E3F3FD')}
        {shade('r', '#8ADCFD', '#38BDF8')}
        {shade('b', '#FFFFFF', '#DDF1FC')}
      </defs>
      <rect width="256" height="256" rx="77" fill={`url(#${id}t)`} />
      <g transform="translate(20.5 22.5) scale(.84)">
        <path d={LEFT} fill={`url(#${id}l)`} />
        <path d={RIGHT} fill={`url(#${id}r)`} />
        <path d={size < 48 ? PLAIN_BRAIN : BRAIN} fill={`url(#${id}b)`} />
      </g>
    </svg>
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
