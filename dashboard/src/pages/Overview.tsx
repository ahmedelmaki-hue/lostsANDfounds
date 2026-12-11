import { useState, type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Copy, Download, FileText, Flag, PackageCheck, Search, Sparkles, Users, type LucideIcon } from 'lucide-react';
import type { Report, Stats } from '../lib/api';
import { fmtDate, useApi } from '../lib/hooks';
import { categoryName, cityName, dateLocale, useLang } from '../lib/i18n';
import { Badge, Empty, ErrorBox, PageHeader, Segmented, Thumb, TypeText } from '../components/ui';

// Same lost / found colours as the mobile app (orange-700 / teal-700, both >= 4.5:1 on white).
const FOUND = '#0f766e';
const LOST = '#c2410c';
const GRID = '#eef1f5';
const AXIS = { fontSize: 12, fill: '#64748b' };

function ChartTooltip({ active, payload, label }: Partial<TooltipContentProps<number, string>>) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-line bg-white/95 px-3 py-2 text-xs shadow-raised backdrop-blur">
      {label && <div className="mb-1 font-semibold text-ink">{label}</div>}
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="flex items-center gap-2 py-0.5">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          <span className="text-slate-600">{p.name}</span>
          <span className="ms-auto ps-4 font-semibold tabular-nums text-ink">{p.value}</span>
        </div>
      ))}
    </div>
  );
}

function Legend({ items }: { items: { color: string; label: string }[] }) {
  return (
    <div className="flex items-center gap-4 text-xs text-slate-600">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

function Card({ title, subtitle, right, children, className = '' }: { title: string; subtitle?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-5 ${className}`}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="section-title">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

/** One of the four number tiles; `highlight` is the solid teal "returned" tile. */
function Kpi({ label, value, hint, icon: Icon, to, highlight = false }: { label: string; value: number | string; hint: string; icon: LucideIcon; to?: string; highlight?: boolean }) {
  const body = (
    <div
      className={`flex h-full flex-col justify-between gap-3 rounded-[18px] p-4 transition duration-200 ${
        highlight ? 'bg-gradient-to-br from-teal-600 to-teal-800 text-white shadow-lg shadow-teal-800/25' : 'bg-white hover:shadow-raised'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className={`text-sm font-semibold ${highlight ? 'text-white' : 'text-slate-600'}`}>{label}</span>
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl ${highlight ? 'bg-white/15' : 'bg-slate-100 text-slate-600'}`}>
          <Icon size={16} aria-hidden />
        </span>
      </div>
      <div className={`text-[34px] font-bold leading-none tabular-nums tracking-tight ${highlight ? '' : 'text-ink'}`}>{value}</div>
      <div className={`truncate text-xs ${highlight ? 'text-teal-50/90' : 'text-slate-500'}`}>{hint}</div>
    </div>
  );
  return to ? (
    <Link to={to} className="block rounded-[18px]">
      {body}
    </Link>
  ) : (
    body
  );
}

function Shortcut({ to, icon: Icon, tone, title, hint }: { to: string; icon: LucideIcon; tone: string; title: string; hint: string }) {
  return (
    <Link to={to} className="card card-hover group flex items-center gap-3.5 p-4">
      <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${tone}`}>
        <Icon size={20} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold text-ink">{title}</span>
        <span className="block truncate text-xs text-slate-500">{hint}</span>
      </span>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink text-white transition group-hover:scale-105">
        <ArrowUpRight size={17} className="rtl:-scale-x-100" aria-hidden />
      </span>
    </Link>
  );
}

function OverviewSkeleton() {
  return (
    <div className="grid gap-4 xl:grid-cols-3" aria-hidden>
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className={`card h-64 p-5 ${i === 3 ? 'xl:col-span-2' : ''}`}>
          <div className="skeleton h-full w-full" />
        </div>
      ))}
    </div>
  );
}

function downloadCsv(rows: Stats['by_day']) {
  const csv = ['day,lost,found', ...rows.map((d) => `${d.day},${d.lost},${d.found}`)].join('\n');
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: 'reports-by-day.csv' });
  a.click();
  URL.revokeObjectURL(url);
}

export default function OverviewPage() {
  const { data: s, error, loading, reload } = useApi<Stats>('/admin/stats');
  const latest = useApi<{ items: Report[] }>('/admin/reports?limit=6');
  const { t, lang } = useLang();
  const navigate = useNavigate();
  const [range, setRange] = useState<'7' | '30'>('7');
  const [q, setQ] = useState('');

  const recoveryRate = s && s.totals.lost ? Math.round((s.totals.returned / Math.max(1, s.totals.lost)) * 100) : 0;
  const days = (s?.by_day ?? []).slice(range === '7' ? -7 : -30).map((d) => ({
    ...d,
    label: range === '7' ? new Date(d.day).toLocaleDateString(dateLocale(), { weekday: 'short' }) : d.day.slice(5).replace('-', '/'),
  }));
  const peak = days.reduce((best, d, i) => (d.lost + d.found > days[best].lost + days[best].found ? i : best), 0);
  // Arabic reads right to left, so the newest day sits on the left edge of the chart.
  const chartDays = (lang === 'ar' ? [...days].reverse() : days).map((d) => ({ ...d, peak: d === days[peak] }));
  const flags = s ? s.open_flags + (s.open_user_reports ?? 0) : 0;
  const queue = s
    ? [
        { label: t('New reports'), n: s.totals.pending, to: '/reports?status=pending', dot: 'bg-lost' },
        { label: t('Flagged content'), n: flags, to: '/flags', dot: 'bg-red-500' },
        { label: t('Possible duplicates'), n: s.open_duplicates ?? 0, to: '/duplicates', dot: 'bg-violet-500' },
      ]
    : [];
  const waiting = queue.reduce((sum, i) => sum + i.n, 0);
  const isToday = (d: string) => new Date(d).toDateString() === new Date().toDateString();

  return (
    <>
      <PageHeader
        title={t('Administration')}
        subtitle={t('Platform activity in Tripoli')}
        actions={
          s && (
            <button className="btn-primary min-h-10" onClick={() => downloadCsv(s.by_day)}>
              <Download size={16} aria-hidden /> {t('Export')}
            </button>
          )
        }
      />
      <ErrorBox error={error} onRetry={reload} />
      {loading && !s && <OverviewSkeleton />}
      {s && (
        <div className="space-y-4 md:space-y-5">
          <div className="grid gap-4 md:gap-5 xl:grid-cols-3">
            {/* What is waiting for the admin */}
            <section className="card flex flex-col p-5">
              <h2 className="section-title">{t('Waiting for your decision')}</h2>
              <div className="my-4 flex items-baseline gap-3">
                <span className="text-[56px] font-bold leading-none tabular-nums text-ink">{waiting}</span>
                <span className="text-sm text-slate-500">{t('items need review')}</span>
              </div>
              <ul className="mt-auto space-y-1.5 rounded-2xl bg-slate-100/70 p-1.5">
                {queue.map((i) => (
                  <li key={i.to}>
                    <Link to={i.to} className="flex items-center gap-2.5 rounded-xl bg-white px-3.5 py-2.5 text-sm shadow-card transition hover:shadow-raised">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${i.dot}`} aria-hidden />
                      <span className="flex-1 truncate font-medium text-ink">{i.label}</span>
                      <span className="font-bold tabular-nums text-ink">{i.n}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>

            {/* Key numbers */}
            <div className="grid grid-cols-2 gap-2 rounded-[22px] border border-white/90 bg-white/50 p-2 shadow-card">
              <Kpi highlight label={t('Returned to owners')} value={s.totals.returned} hint={t('{n}% of lost reports', { n: recoveryRate })} icon={PackageCheck} />
              <Kpi label={t('Total reports')} value={s.totals.reports} hint={t('{lost} lost · {found} found', { lost: s.totals.lost, found: s.totals.found })} icon={FileText} to="/reports?status=all" />
              <Kpi label={t('Matches')} value={s.matches} hint={t('{n} reports matched', { n: s.totals.matched })} icon={Sparkles} to="/matches" />
              <Kpi label={t('Users')} value={s.users} hint={t('{n} blocked', { n: s.blocked })} icon={Users} to="/users" />
            </div>

            {/* Reports per day */}
            <Card
              title={t(range === '7' ? 'Reports this week' : 'Reports — last 30 days')}
              subtitle={t('Lost and found reported per day')}
              right={
                <Segmented
                  label={t('Period')}
                  value={range}
                  onChange={setRange}
                  options={[
                    { value: '7', label: t('7 days') },
                    { value: '30', label: t('30 days') },
                  ]}
                />
              }
            >
              <Legend items={[{ color: LOST, label: t('Lost') }, { color: FOUND, label: t('Found') }]} />
              <div className="mt-3 h-52" dir="ltr">
                <ResponsiveContainer>
                  <BarChart data={chartDays} margin={{ top: 4, right: 4, left: 4, bottom: 0 }} barCategoryGap={range === '7' ? '28%' : '18%'}>
                    <CartesianGrid stroke={GRID} vertical={false} />
                    <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} interval={range === '7' ? 0 : 4} dy={4} />
                    <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} width={28} orientation={lang === 'ar' ? 'right' : 'left'} />
                    <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f1f5f9' }} />
                    <Bar dataKey="lost" stackId="d" name={t('Lost')} fill={LOST} maxBarSize={30}>
                      {chartDays.map((d) => (
                        <Cell key={d.day} fillOpacity={d.peak ? 1 : 0.72} />
                      ))}
                    </Bar>
                    <Bar dataKey="found" stackId="d" name={t('Found')} fill={FOUND} radius={[6, 6, 0, 0]} maxBarSize={30}>
                      {chartDays.map((d) => (
                        <Cell key={d.day} fillOpacity={d.peak ? 1 : 0.72} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <div className="grid gap-4 md:gap-5 xl:grid-cols-3">
            {/* Latest reports */}
            <Card
              className="xl:col-span-2"
              title={t('Latest reports')}
              right={
                <div className="flex flex-wrap items-center gap-2">
                  <form
                    role="search"
                    className="relative"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (q.trim()) navigate(`/reports?status=all&q=${encodeURIComponent(q.trim())}`);
                    }}
                  >
                    <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
                    <input
                      className="input min-h-9 w-56 rounded-full border-transparent bg-slate-100/80 ps-9 shadow-none"
                      type="search"
                      placeholder={t('Search reports')}
                      aria-label={t('Search reports')}
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                    />
                  </form>
                  <Link to="/reports?status=all" className="btn-ghost btn-sm min-h-9">
                    {t('View all')}
                  </Link>
                </div>
              }
            >
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th className="th">{t('Report')}</th>
                      <th className="th">{t('Type')}</th>
                      <th className="th">{t('Area')}</th>
                      <th className="th">{t('Status')}</th>
                      <th className="th">{t('Time')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {latest.data?.items.map((r) => (
                      <tr key={r.id} className="tr-hover cursor-pointer" onClick={() => navigate(`/reports?status=${r.status}&id=${r.id}`)}>
                        <td className="td">
                          <div className="flex items-center gap-2.5">
                            <Thumb src={r.photo_urls[0]} category={r.category} type={r.type} className="h-9 w-9" />
                            <span className="max-w-[240px] truncate font-semibold text-ink">{r.title}</span>
                          </div>
                        </td>
                        <td className="td">
                          <TypeText type={r.type} />
                        </td>
                        <td className="td max-w-[180px] truncate text-slate-600">{r.address_text || cityName(r.city) || '—'}</td>
                        <td className="td">
                          <Badge value={r.status} />
                        </td>
                        <td className="td whitespace-nowrap tabular-nums text-slate-500">
                          {isToday(r.created_at) ? new Date(r.created_at).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' }) : fmtDate(r.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {latest.data?.items.length === 0 && <Empty icon={FileText}>{t('No reports here.')}</Empty>}
              </div>
            </Card>

            <div className="flex flex-col gap-4 md:gap-5">
              <section className="card p-5">
                <h2 className="section-title">{t('Recovery rate')}</h2>
                <p className="text-xs text-slate-500">{t('Lost items that went back to their owners')}</p>
                <div className="mt-4 flex flex-wrap items-baseline gap-x-2.5">
                  <span className="text-[34px] font-bold leading-none tabular-nums text-ink">{recoveryRate}%</span>
                  <span className="text-sm text-slate-500">{t('{a} of {b} lost reports', { a: s.totals.returned, b: s.totals.lost })}</span>
                </div>
                <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={recoveryRate} aria-valuemin={0} aria-valuemax={100} aria-label={t('Recovery rate')}>
                  <div className="h-full rounded-full bg-found transition-[width] duration-500" style={{ width: `${Math.min(100, recoveryRate)}%` }} />
                </div>
                <div className="mt-3 flex justify-between gap-2 text-xs text-slate-500">
                  <span>{t('{n} reports matched', { n: s.totals.matched })}</span>
                  <span>{t('{n} pending requests', { n: s.pending_claims })}</span>
                </div>
              </section>
              <Shortcut to="/duplicates" icon={Copy} tone="bg-violet-100/80 text-violet-700" title={t('Possible duplicates')} hint={t('{n} waiting for a decision', { n: s.open_duplicates ?? 0 })} />
              <Shortcut to="/flags" icon={Flag} tone="bg-red-100/80 text-red-600" title={t('Flagged content')} hint={t('{n} waiting for a decision', { n: flags })} />
            </div>
          </div>

          <div className="grid gap-4 md:gap-5 xl:grid-cols-2">
            <Card title={t('Most frequently lost items')}>
              {s.by_category.length === 0 ? (
                <Empty>{t('No data yet.')}</Empty>
              ) : (
                <div className="h-72" dir="ltr">
                  <ResponsiveContainer>
                    <BarChart data={s.by_category.map((c) => ({ ...c, category: categoryName(c.category) }))} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }} barCategoryGap={6}>
                      <CartesianGrid stroke={GRID} horizontal={false} />
                      <XAxis type="number" tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
                      <YAxis type="category" dataKey="category" tick={AXIS} tickLine={false} axisLine={false} width={116} />
                      <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f1f5f9' }} />
                      <Bar dataKey="lost" name={t('Lost reports')} fill={LOST} radius={[0, 6, 6, 0]} maxBarSize={20} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>

            {/* The service covers Tripoli only: reports are broken down by area of the city. */}
            {s.by_area && (
              <Card title={t('Reports by area of Tripoli')} right={<Legend items={[{ color: LOST, label: t('Lost') }, { color: FOUND, label: t('Found') }]} />}>
                {s.by_area.length === 0 ? (
                  <Empty>{t('No data yet.')}</Empty>
                ) : (
                  <div style={{ height: Math.max(160, s.by_area.length * 34 + 30) }} dir="ltr">
                    <ResponsiveContainer>
                      <BarChart data={s.by_area.map((a) => ({ ...a, name: lang === 'ar' ? a.name_ar : a.name_en }))} layout="vertical" margin={{ top: 0, right: 16, left: 8, bottom: 0 }} barCategoryGap={6}>
                        <CartesianGrid stroke={GRID} horizontal={false} />
                        <XAxis type="number" tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
                        <YAxis type="category" dataKey="name" tick={AXIS} tickLine={false} axisLine={false} width={150} />
                        <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f1f5f9' }} />
                        <Bar dataKey="lost" stackId="a" name={t('Lost')} fill={LOST} maxBarSize={20} />
                        <Bar dataKey="found" stackId="a" name={t('Found')} fill={FOUND} radius={[0, 6, 6, 0]} maxBarSize={20} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
                <p className="mt-2 text-xs text-slate-500">{t('Each report is counted in the area nearest to its point on the map.')}</p>
              </Card>
            )}
          </div>
        </div>
      )}
    </>
  );
}
