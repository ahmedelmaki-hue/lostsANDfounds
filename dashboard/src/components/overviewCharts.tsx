import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Package, TrendingDown, TrendingUp } from 'lucide-react';
import type { Stats } from '../lib/api';
import { categoryName, dateLocale, useLang } from '../lib/i18n';
import { CountUp, useCountUp } from './CountUp';
import { categoryIcon, Empty } from './ui';

// Lost / found on the dark week card (both >= 6:1 on the ink background).
const LOST_ON_INK = '#fb923c';
const FOUND_ON_INK = '#2dd4bf';

const dayKey = (d: Date) => d.toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

/** The blue card, like the app's smart search card: everything waiting for the admin, each line opens its queue. */
export function WaitingCard({ queue }: { queue: { label: string; n: number; to: string }[] }) {
  const { t } = useLang();
  const total = queue.reduce((s, i) => s + i.n, 0);
  return (
    <section className="flex min-h-[340px] flex-col justify-between gap-5 glass-brand rounded-[28px] p-5 text-white">
      <div>
        <h2 className="text-lg font-bold leading-snug">{t('Waiting for your decision')}</h2>
        <div className="mt-2 flex items-center gap-3.5">
          <span className={`font-bold leading-none tabular-nums ${total > 99 ? 'text-[80px]' : 'text-[104px]'}`}>
            <CountUp value={total} />
          </span>
          <span className="font-medium text-white">{t('items need review')}</span>
        </div>
      </div>
      <ul className="space-y-1.5">
        {queue.map((i) => (
          <li key={i.to}>
            <Link to={i.to} className="flex min-h-11 items-center gap-2.5 rounded-full bg-white/12 px-4 text-[15px] transition-colors hover:bg-white/25">
              <span className="flex-1 truncate font-semibold">{i.label}</span>
              <span className="text-[17px] font-bold tabular-nums">
                <CountUp value={i.n} />
              </span>
              <ArrowLeft size={16} className="ltr:rotate-180" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Recovery rate as a half gauge that fills from the inline start. */
export function RecoveryCard({ totals, pendingClaims }: { totals: Stats['totals']; pendingClaims: number }) {
  const { t } = useLang();
  const rate = totals.lost ? Math.round((totals.returned_lost / totals.lost) * 100) : 0;
  // The arc and the number in it move together.
  const { ref, shown } = useCountUp<HTMLDivElement>(rate);
  const arc = 'M 10 80 A 70 70 0 0 1 150 80';
  return (
    <section className="flex min-h-[340px] flex-col justify-between gap-4 glass-card rounded-[28px] p-5 sm:p-6">
      <div>
        <h2 className="section-title">{t('Recovery rate')}</h2>
        <p className="text-[13px] text-slate-500">{t('Lost items that went back to their owners')}</p>
      </div>
      <div ref={ref} className="relative mx-auto w-full max-w-[290px]">
        <svg viewBox="0 0 160 82" className="block w-full rtl:-scale-x-100" role="img" aria-label={`${t('Recovery rate')}: ${rate}%`}>
          <path d={arc} fill="none" stroke="#e8ecf1" strokeWidth="16" />
          {shown > 0 && <path d={arc} fill="none" stroke="#0f766e" strokeWidth="16" pathLength={100} strokeDasharray={`${Math.min(100, shown)} 200`} />}
        </svg>
        <div className="absolute inset-x-0 bottom-0 text-center" aria-hidden>
          <div className="text-5xl font-bold leading-none tabular-nums text-ink">{Math.round(shown)}%</div>
          <div className="mt-1.5 text-[13px] text-slate-500">{t('{a} of {b} lost reports', { a: totals.returned_lost, b: totals.lost })}</div>
        </div>
      </div>
      <div className="flex justify-between gap-2 border-t border-line pt-3.5 text-[13px] font-medium text-slate-700">
        <span>{t('{n} reports matched', { n: totals.matched })}</span>
        <span>{t('{n} pending requests', { n: pendingClaims })}</span>
      </div>
    </section>
  );
}

/** Reports per day: lost and found stacked in one bar, total on top, busiest day highlighted. */
export function WeekCard({ byDay }: { byDay: Stats['by_day'] }) {
  const { t } = useLang();
  const [range, setRange] = useState<'7' | '30'>('7');
  const thin = range === '30';
  const days = byDay.slice(thin ? -30 : -7);
  const prev = thin ? [] : byDay.slice(-14, -7);

  const sum = (list: typeof days) => list.reduce((s, d) => s + d.lost + d.found, 0);
  const total = sum(days);
  const lost = days.reduce((s, d) => s + d.lost, 0);
  const prevTotal = sum(prev);
  // Compared with the 7 days before; the 30-day view has no earlier period in the data.
  const delta = prev.length === 7 && prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;

  const max = Math.max(1, ...days.map((d) => d.lost + d.found));
  const peak = total ? days.findIndex((d) => d.lost + d.found === max) : -1;
  const today = dayKey(new Date());
  const title = t(thin ? 'Reports — last 30 days' : 'Reports this week');
  const seg = (v: number) => ({ height: `${(v / max) * 168}px`, minHeight: 6 });

  const label = (day: string, i: number) => {
    if (day === today) return t('Today');
    if (!thin) return new Date(`${day}T12:00:00`).toLocaleDateString(dateLocale(), { weekday: dateLocale().startsWith('ar') ? 'long' : 'short' });
    return (days.length - 1 - i) % 7 === 0 ? `${Number(day.slice(8))}/${Number(day.slice(5, 7))}` : '';
  };

  return (
    <section className="flex min-h-[340px] flex-col gap-5 glass-tint rounded-[28px] bg-ink/90 p-5 text-white sm:flex-row sm:gap-4">
      <div className="flex shrink-0 flex-col justify-between gap-4 sm:w-40 @min-[1250px]:w-44">
        <div>
          <h2 className="text-lg font-bold leading-snug">{title}</h2>
          <div className="mt-2 text-7xl font-bold leading-none tabular-nums">
            <CountUp value={total} />
          </div>
          {delta !== null && (
            <div className={`mt-3 flex items-center gap-1.5 whitespace-nowrap text-[13px] font-medium ${delta >= 0 ? 'text-teal-300' : 'text-orange-300'}`}>
              {delta >= 0 ? <TrendingUp size={17} aria-hidden /> : <TrendingDown size={17} aria-hidden />}
              {t('{n}% vs last week', { n: Math.abs(delta) })}
            </div>
          )}
        </div>
        <dl className="flex gap-6 sm:block sm:space-y-2.5">
          {(
            [
              ['Lost', lost, LOST_ON_INK],
              ['Found', total - lost, FOUND_ON_INK],
            ] as const
          ).map(([name, n, color]) => (
            <div key={name} className="flex items-center gap-2.5">
              <span className="h-3 w-3 shrink-0 rounded" style={{ background: color }} aria-hidden />
              <dt className="flex-1 text-[15px] text-slate-300">{t(name)}</dt>
              <dd className="text-lg font-bold tabular-nums">
                <CountUp value={n} />
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
        <div className="flex justify-end">
          <div role="tablist" aria-label={t('Period')} className="flex gap-0.5 rounded-full bg-white/10 p-1">
            {(['7', '30'] as const).map((r) => (
              <button
                key={r}
                role="tab"
                aria-selected={range === r}
                onClick={() => setRange(r)}
                className={`min-h-9 cursor-pointer rounded-full px-3.5 text-[13px] transition-colors ${range === r ? 'bg-white font-bold text-ink' : 'font-medium text-slate-300 hover:text-white'}`}
              >
                {t(`${r} days`)}
              </button>
            ))}
          </div>
        </div>
        {/* Oldest day at the inline start: right in Arabic, left in English. */}
        <ul className={`flex items-stretch ${thin ? 'gap-px' : 'gap-1'}`} aria-label={title}>
          {days.map((d, i) => {
            const n = d.lost + d.found;
            const hot = i === peak;
            const name = new Date(`${d.day}T12:00:00`).toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'short' });
            return (
              <li
                key={d.day}
                className={`group relative flex min-w-0 flex-1 flex-col items-center justify-end gap-2 rounded-2xl pb-2.5 pt-3 transition-colors hover:bg-white/10 ${hot && !thin ? 'bg-white/10' : ''}`}
                aria-label={`${name}: ${t('{lost} lost · {found} found', { lost: d.lost, found: d.found })}`}
              >
                {!thin && <span className={`text-sm font-bold tabular-nums ${hot ? 'text-white' : 'text-slate-300'}`}>{n}</span>}
                <div className={`flex flex-col justify-end ${thin ? 'w-2/3 max-w-3 gap-0.5' : 'w-3/4 max-w-[34px] gap-1'}`}>
                  {d.found > 0 && <div className={thin ? 'rounded-[3px]' : 'rounded-lg'} style={{ ...seg(d.found), background: FOUND_ON_INK }} />}
                  {d.lost > 0 && <div className={thin ? 'rounded-[3px]' : 'rounded-lg'} style={{ ...seg(d.lost), background: LOST_ON_INK }} />}
                  {n === 0 && <div className="h-1.5 rounded-full bg-white/20" />}
                </div>
                <span className={`h-5 whitespace-nowrap text-center text-[11px] @min-[1250px]:text-[13px] ${thin ? 'w-0 overflow-visible [direction:ltr]' : ''} ${d.day === today ? 'font-bold text-white' : 'text-slate-300'}`}>
                  <span className={thin ? 'inline-block -translate-x-1/2' : ''}>{label(d.day, i)}</span>
                </span>
                <div className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-xl bg-white px-3 py-2 text-xs text-slate-600 shadow-overlay group-hover:block ${i < days.length / 3 ? 'start-0' : i > (days.length * 2) / 3 ? 'end-0' : ''}`} aria-hidden>
                  <div className="font-bold text-ink">{name}</div>
                  {t('{lost} lost · {found} found', { lost: d.lost, found: d.found })}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/** Most frequently lost kinds of item as ranked bars; the bar length is relative to the first. */
export function CategoriesCard({ data }: { data: Stats['by_category'] }) {
  const { t } = useLang();
  const items = data.filter((c) => c.lost > 0).sort((a, b) => b.lost - a.lost);
  const total = items.reduce((s, c) => s + c.lost, 0);
  // Four biggest kinds; everything else (and the "other" category itself) folds into one line.
  const top = items.filter((c) => c.category !== 'other').slice(0, 4);
  const rest = total - top.reduce((s, c) => s + c.lost, 0);
  const rows = [
    ...top.map((c) => ({ key: c.category, label: categoryName(c.category), icon: categoryIcon(c.category), n: c.lost, other: false })),
    ...(rest > 0 ? [{ key: '_other', label: categoryName('other'), icon: Package, n: rest, other: true }] : []),
  ];
  const max = Math.max(1, ...rows.map((r) => r.n));

  return (
    <section className="flex flex-col glass-card rounded-[28px] p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="section-title">{t('Most frequently lost items')}</h2>
        {total > 0 && <span className="text-[13px] text-slate-500">{t('Out of {n} lost reports', { n: total })}</span>}
      </div>
      {total === 0 ? (
        <Empty>{t('No data yet.')}</Empty>
      ) : (
        <ul className="flex flex-1 flex-col justify-around gap-4">
          {rows.map(({ key, label, icon: Icon, n, other }) => (
            <li key={key} className="flex items-center gap-3.5">
              <span className={`grid h-[42px] w-[42px] shrink-0 place-items-center rounded-xl ${other ? 'bg-slate-200/70 text-slate-600' : 'bg-orange-100/80 text-lost'}`}>
                <Icon size={20} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">{label}</span>
                  <span className="font-bold tabular-nums text-ink">{n}</span>
                  <span className="w-10 text-end text-[13px] tabular-nums text-slate-500">{Math.round((n / total) * 100)}%</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-500/12" aria-hidden>
                  <div className={`h-full rounded-full ${other ? 'bg-slate-400' : 'bg-lost'}`} style={{ width: `${(n / max) * 100}%` }} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Blue ramp: teal and orange already mean found and lost on this page.
const TILE_SHADES = [
  { box: 'bg-brand-100', title: 'text-brand-700', sub: 'text-brand-600' },
  { box: 'bg-brand-200', title: 'text-brand-700', sub: 'text-brand-700' },
  { box: 'bg-[#7dd3fc]', title: 'text-brand-700', sub: 'text-brand-700' },
  { box: 'bg-brand-500', title: 'text-white', sub: 'text-brand-100' },
  { box: 'bg-brand-700', title: 'text-white', sub: 'text-brand-100' },
];

/** Share of the busiest area at which a tile moves to the next darker shade. */
const SHADE_STEPS = [0.3, 0.5, 0.72, 0.9];

/** Reports per area of Tripoli as tiles: the darker the tile, the more reports. */
export function AreasCard({ areas }: { areas: NonNullable<Stats['by_area']> }) {
  const { t, lang } = useLang();
  const list = areas.filter((a) => a.count > 0).sort((a, b) => b.count - a.count);
  const max = list[0]?.count ?? 1;

  const tile = (a: (typeof list)[number], first: boolean, className: string) => {
    const shade = TILE_SHADES[SHADE_STEPS.filter((step) => a.count / max >= step).length];
    return (
      <li key={a.area} className={`flex min-h-[122px] flex-col justify-between gap-2 glass-tint rounded-[20px] p-3.5 ${shade.box} ${className}`}>
        <span className={`truncate text-[15px] font-semibold ${shade.title}`}>{lang === 'ar' ? a.name_ar : a.name_en}</span>
        <div>
          <div className={`font-bold leading-none tabular-nums ${shade.title} ${first ? 'text-[38px]' : 'text-[26px]'}`}>
            <CountUp value={a.count} />
          </div>
          <div className={`mt-1.5 text-xs ${shade.sub}`}>{t('{lost} lost · {found} found', { lost: a.lost, found: a.found })}</div>
        </div>
      </li>
    );
  };

  return (
    <section className="flex flex-col glass-card rounded-[28px] p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="section-title">{t('Reports by area of Tripoli')}</h2>
        {list.length > 0 && <span className="text-[13px] text-slate-500">{t('The darker the tile, the more reports')}</span>}
      </div>
      {list.length === 0 ? (
        <Empty>{t('No data yet.')}</Empty>
      ) : (
        <>
          <ul className="grid flex-1 grid-cols-2 gap-2 sm:flex">{list.slice(0, 3).map((a, i) => tile(a, i === 0, i === 0 ? 'col-span-2 sm:flex-[1.4]' : 'sm:flex-1'))}</ul>
          {list.length > 3 && <ul className="mt-2 flex flex-1 flex-wrap gap-2">{list.slice(3).map((a) => tile(a, false, 'min-w-0 flex-[1_1_132px] sm:flex-[1_1_176px]'))}</ul>}
        </>
      )}
      <p className="mt-4 text-xs text-slate-500">{t('Each report is counted in the area nearest to its point on the map.')}</p>
    </section>
  );
}
