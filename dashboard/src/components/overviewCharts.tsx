import { useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Package } from 'lucide-react';
import type { Stats } from '../lib/api';
import { categoryName, dateLocale, useLang } from '../lib/i18n';
import { categoryIcon, Empty, Segmented } from './ui';

// Same lost / found colours as the mobile app (orange-700 / teal-700, both >= 4.5:1 on white).
const LOST = '#c2410c';
const FOUND = '#0f766e';

const dayKey = (d: Date) => d.toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

function Dot({ color }: { color: string }) {
  return <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden />;
}

/** Reports per day: rounded lost / found bars side by side, busiest day highlighted. */
export function WeekCard({ byDay }: { byDay: Stats['by_day'] }) {
  const { t, lang } = useLang();
  const [range, setRange] = useState<'7' | '30'>('7');
  const n = range === '7' ? 7 : 30;
  const days = byDay.slice(-n);
  const prev = range === '7' ? byDay.slice(-14, -7) : [];

  const sum = (list: typeof days) => list.reduce((s, d) => s + d.lost + d.found, 0);
  const total = sum(days);
  const lost = days.reduce((s, d) => s + d.lost, 0);
  const prevTotal = sum(prev);
  // Compared with the 7 days before; the 30-day view has no earlier period in the data.
  const delta = prev.length === 7 && prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;

  const max = Math.max(1, ...days.map((d) => Math.max(d.lost, d.found)));
  const peak = total ? days.reduce((best, d, i) => (d.lost + d.found > days[best].lost + days[best].found ? i : best), 0) : -1;
  const today = dayKey(new Date());
  const thin = range === '30';
  const barH = (v: number) => (v ? Math.max(6, (v / max) * 128) : 4);

  const label = (day: string, i: number) => {
    if (day === today) return t('Today');
    if (!thin) return new Date(`${day}T12:00:00`).toLocaleDateString(dateLocale(), { weekday: lang === 'ar' ? 'long' : 'short' });
    return (days.length - 1 - i) % 5 === 0 ? day.slice(8) + '/' + day.slice(5, 7) : '';
  };

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="section-title">{t(range === '7' ? 'Reports this week' : 'Reports — last 30 days')}</h2>
          <p className="text-xs text-slate-500">{t('Lost and found reported per day')}</p>
        </div>
        <Segmented
          label={t('Period')}
          value={range}
          onChange={setRange}
          options={[
            { value: '7', label: t('7 days') },
            { value: '30', label: t('30 days') },
          ]}
        />
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <div className="text-xs text-slate-500">{t('Total')}</div>
          <div className="flex items-center gap-2">
            <span className="text-2xl font-bold tabular-nums text-ink">{total}</span>
            {delta !== null && (
              <span className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${delta >= 0 ? 'bg-teal-50 text-found' : 'bg-orange-50 text-lost'}`}>
                {delta >= 0 ? <ArrowUpRight size={12} aria-hidden /> : <ArrowDownRight size={12} aria-hidden />}
                {t('{n}% vs last week', { n: Math.abs(delta) })}
              </span>
            )}
          </div>
        </div>
        <div>
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Dot color={LOST} /> {t('Lost')}
          </div>
          <div className="text-lg font-bold tabular-nums text-ink">{lost}</div>
        </div>
        <div>
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Dot color={FOUND} /> {t('Found')}
          </div>
          <div className="text-lg font-bold tabular-nums text-ink">{total - lost}</div>
        </div>
      </div>

      {/* Oldest day at the inline start: right in Arabic, left in English. */}
      <div className="mt-3 flex h-44 items-end justify-between gap-0.5 border-b border-dashed border-slate-200 pt-6" role="img" aria-label={t(range === '7' ? 'Reports this week' : 'Reports — last 30 days')}>
        {days.map((d, i) => {
          const hot = i === peak;
          return (
            <div key={d.day} className="group relative flex h-full flex-1 flex-col items-center justify-end">
              {hot && !thin && (
                <span className="mb-1.5 rounded-full bg-ink px-2 py-px text-[11px] font-semibold tabular-nums text-white" aria-hidden>
                  {d.lost + d.found}
                </span>
              )}
              <div className={`flex items-end ${thin ? 'gap-px' : 'gap-1'}`}>
                {[
                  [d.lost, LOST],
                  [d.found, FOUND],
                ].map(([v, color], k) => (
                  <div
                    key={k}
                    className={`rounded-full transition-[height,opacity] duration-300 group-hover:opacity-100 ${thin ? 'w-1' : 'w-3.5'}`}
                    style={{ height: barH(v as number), background: v ? (color as string) : '#e2e8f0', opacity: v ? (hot ? 1 : 0.55) : 1 }}
                  />
                ))}
              </div>
              {/* Hover / focus details */}
              <div className="pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-xl border border-line bg-white px-3 py-2 text-xs shadow-raised group-hover:block">
                <div className="mb-1 font-semibold text-ink">{new Date(`${d.day}T12:00:00`).toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'short' })}</div>
                <div className="flex items-center gap-1.5 text-slate-600">
                  <Dot color={LOST} /> {t('Lost')} <span className="ms-auto ps-3 font-semibold tabular-nums text-ink">{d.lost}</span>
                </div>
                <div className="flex items-center gap-1.5 text-slate-600">
                  <Dot color={FOUND} /> {t('Found')} <span className="ms-auto ps-3 font-semibold tabular-nums text-ink">{d.found}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex justify-between gap-0.5">
        {days.map((d, i) => (
          <span key={d.day} className={`flex-1 truncate text-center text-[11px] ${d.day === today ? 'font-bold text-ink' : 'text-slate-500'}`}>
            {label(d.day, i)}
          </span>
        ))}
      </div>
    </section>
  );
}

const SLICE_COLORS = ['#c2410c', '#ea580c', '#f59e0b', '#0f766e'];
const OTHER_COLOR = '#94a3b8';

/** Most frequently lost kinds of item: donut with the total + ranked list with icons. */
export function CategoriesCard({ data }: { data: Stats['by_category'] }) {
  const { t } = useLang();
  const items = data.filter((c) => c.lost > 0).sort((a, b) => b.lost - a.lost);
  const total = items.reduce((s, c) => s + c.lost, 0);
  // Four biggest kinds; everything else (and the "other" category itself) folds into one slice.
  const top = items.filter((c) => c.category !== 'other').slice(0, 4);
  const rest = total - top.reduce((s, c) => s + c.lost, 0);
  const slices = [
    ...top.map((c, i) => ({ key: c.category, label: categoryName(c.category), icon: categoryIcon(c.category), n: c.lost, color: SLICE_COLORS[i] })),
    ...(rest > 0 ? [{ key: '_other', label: categoryName('other'), icon: Package, n: rest, color: OTHER_COLOR }] : []),
  ];

  let offset = 0;
  const gap = slices.length > 1 ? 1.6 : 0;

  return (
    <section className="card p-5">
      <h2 className="section-title">{t('Most frequently lost items')}</h2>
      <p className="text-xs text-slate-500">{t('Out of all lost reports')}</p>
      {total === 0 ? (
        <Empty>{t('No data yet.')}</Empty>
      ) : (
        <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row">
          <div className="relative h-36 w-36 shrink-0">
            <svg viewBox="0 0 42 42" className="h-full w-full -rotate-90" aria-hidden>
              <circle cx="21" cy="21" r="15.9155" fill="none" stroke="#f1f5f9" strokeWidth="5" />
              {slices.map((s) => {
                const p = (s.n / total) * 100;
                const el = (
                  <circle
                    key={s.key}
                    cx="21"
                    cy="21"
                    r="15.9155"
                    fill="none"
                    stroke={s.color}
                    strokeWidth="5"
                    strokeLinecap={gap ? 'round' : 'butt'}
                    strokeDasharray={`${Math.max(0.1, p - gap)} ${100 - p + gap}`}
                    strokeDashoffset={-offset}
                  />
                );
                offset += p;
                return el;
              })}
            </svg>
            <div className="absolute inset-0 grid place-items-center text-center">
              <div>
                <div className="text-2xl font-bold tabular-nums text-ink">{total}</div>
                <div className="text-[11px] text-slate-500">{t('Lost')}</div>
              </div>
            </div>
          </div>
          <ul className="w-full min-w-0 flex-1 space-y-2">
            {slices.map(({ key, label, icon: Icon, n, color }) => (
              <li key={key} className="flex items-center gap-2.5 text-sm">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl" style={{ background: `${color}1f`, color }}>
                  <Icon size={16} aria-hidden />
                </span>
                <span className="min-w-0 flex-1 truncate text-ink">{label}</span>
                <span className="font-bold tabular-nums text-ink">{n}</span>
                <span className="w-10 text-end text-xs tabular-nums text-slate-500">{Math.round((n / total) * 100)}%</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

const TILE_SHADES = [
  { box: 'bg-teal-50', title: 'text-teal-950', sub: 'text-teal-800' },
  { box: 'bg-teal-100', title: 'text-teal-950', sub: 'text-teal-800' },
  { box: 'bg-teal-300/80', title: 'text-teal-950', sub: 'text-teal-900' },
  { box: 'bg-teal-600', title: 'text-white', sub: 'text-teal-50' },
  { box: 'bg-teal-700', title: 'text-white', sub: 'text-teal-50' },
];

/** Reports per area of Tripoli as tiles: the darker the tile, the more reports. */
export function AreasCard({ areas }: { areas: NonNullable<Stats['by_area']> }) {
  const { t, lang } = useLang();
  const list = areas.filter((a) => a.count > 0).sort((a, b) => b.count - a.count);
  const max = list[0]?.count ?? 1;

  return (
    <section className="card p-5">
      <h2 className="section-title">{t('Reports by area of Tripoli')}</h2>
      <p className="text-xs text-slate-500">{t('The darker the tile, the more reports')}</p>
      {list.length === 0 ? (
        <Empty>{t('No data yet.')}</Empty>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {list.map((a, i) => {
            const shade = TILE_SHADES[Math.min(4, Math.floor((a.count / max) * 4.99))];
            const first = i === 0;
            return (
              <li key={a.area} className={`flex flex-col justify-between gap-3 rounded-2xl p-3 ${shade.box} ${first ? 'col-span-2 min-h-28' : 'min-h-24'}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className={`truncate text-sm font-semibold ${shade.title}`}>{lang === 'ar' ? a.name_ar : a.name_en}</span>
                  {first && list.length > 1 && <span className="shrink-0 rounded-full bg-white/20 px-2 py-px text-[11px] font-semibold text-white">{t('Most')}</span>}
                </div>
                <div>
                  <div className={`font-bold tabular-nums leading-none ${shade.title} ${first ? 'text-3xl' : 'text-xl'}`}>{a.count}</div>
                  <div className={`mt-1 text-[11px] ${shade.sub}`}>{t('{lost} lost · {found} found', { lost: a.lost, found: a.found })}</div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-3 text-xs text-slate-500">{t('Each report is counted in the area nearest to its point on the map.')}</p>
    </section>
  );
}
