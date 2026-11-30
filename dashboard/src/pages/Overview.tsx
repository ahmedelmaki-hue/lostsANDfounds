import type { ReactNode } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts';
import { Link } from 'react-router-dom';
import { ArrowUpRight, CheckCircle2, Clock, FileText, Flag, GitCompareArrows, LayoutDashboard, MapPin, ShieldCheck, Users, type LucideIcon } from 'lucide-react';
import type { Stats } from '../lib/api';
import { useApi } from '../lib/hooks';
import { categoryName, cityName, useLang } from '../lib/i18n';
import { Empty, ErrorBox, PageHeader } from '../components/ui';

// Same lost / found colours as the mobile app (orange-700 / teal-700, both >= 4.5:1 on white).
const FOUND = '#0f766e';
const LOST = '#c2410c';
const GRID = '#eef1f5';
const AXIS = { fontSize: 12, fill: '#64748b' };

const TONES = {
  brand: { icon: 'bg-brand-50 text-brand-600 ring-brand-100', bar: 'from-brand-400 to-brand-600' },
  amber: { icon: 'bg-amber-50 text-amber-700 ring-amber-100', bar: 'from-amber-300 to-amber-500' },
  violet: { icon: 'bg-violet-50 text-violet-700 ring-violet-100', bar: 'from-violet-400 to-violet-600' },
  green: { icon: 'bg-emerald-50 text-emerald-700 ring-emerald-100', bar: 'from-emerald-400 to-emerald-600' },
  red: { icon: 'bg-red-50 text-red-700 ring-red-100', bar: 'from-red-400 to-red-600' },
  slate: { icon: 'bg-slate-100 text-slate-700 ring-slate-200', bar: 'from-slate-300 to-slate-500' },
};

function Tile({ label, value, hint, to, icon: Icon, tone = 'brand', compact = false }: {
  label: string;
  value: number | string;
  hint?: string;
  to?: string;
  icon: LucideIcon;
  tone?: keyof typeof TONES;
  compact?: boolean;
}) {
  const c = TONES[tone];
  const body = (
    <div className={`card relative h-full overflow-hidden ${compact ? 'p-4' : 'p-5'} ${to ? 'card-hover' : ''}`}>
      <div className={`absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r ${c.bar} opacity-80`} aria-hidden />
      <div className="flex items-start justify-between gap-3">
        <div className={`grid shrink-0 place-items-center rounded-xl ring-1 ring-inset ${c.icon} ${compact ? 'h-9 w-9' : 'h-10 w-10'}`}>
          <Icon size={compact ? 17 : 19} aria-hidden />
        </div>
        {to && <ArrowUpRight size={16} className="text-slate-300 transition-colors group-hover:text-brand-500 rtl:-scale-x-100" aria-hidden />}
      </div>
      <div className={`mt-4 font-bold tabular-nums tracking-tight text-ink ${compact ? 'text-2xl' : 'text-3xl'}`}>{value}</div>
      <div className="mt-0.5 text-sm font-medium text-slate-600">{label}</div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </div>
  );
  return to ? (
    <Link to={to} className="group block rounded-2xl">
      {body}
    </Link>
  ) : (
    body
  );
}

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

function ChartCard({ title, subtitle, right, children, className = '' }: { title: string; subtitle?: string; right?: ReactNode; children: ReactNode; className?: string }) {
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

function OverviewSkeleton() {
  return (
    <div aria-hidden>
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="card space-y-4 p-5">
            <div className="skeleton h-10 w-10 rounded-xl" />
            <div className="skeleton h-7 w-16" />
            <div className="skeleton h-3.5 w-24" />
          </div>
        ))}
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="card h-[118px] p-4">
            <div className="skeleton h-full w-full" />
          </div>
        ))}
      </div>
      <div className="card h-80 p-5">
        <div className="skeleton h-full w-full" />
      </div>
    </div>
  );
}

export default function OverviewPage() {
  const { data: s, error, loading, reload } = useApi<Stats>('/admin/stats');
  const { t } = useLang();

  const recoveryRate = s && s.totals.lost ? Math.round((s.totals.returned / Math.max(1, s.totals.lost)) * 100) : 0;
  const days = (s?.by_day ?? []).map((d) => ({ ...d, label: d.day.slice(5) }));
  const maxCity = Math.max(1, ...(s?.by_city ?? []).map((c) => c.count));

  return (
    <>
      <PageHeader title={t('Overview')} subtitle={t('Platform activity across Libya')} icon={LayoutDashboard} />
      <ErrorBox error={error} onRetry={reload} />
      {loading && !s && <OverviewSkeleton />}
      {s && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Tile label={t('Pending review')} value={s.totals.pending} hint={t('Reports waiting for approval')} to="/reports?status=pending" icon={Clock} tone="amber" />
            <Tile label={t('Total reports')} value={s.totals.reports} hint={t('{lost} lost · {found} found', { lost: s.totals.lost, found: s.totals.found })} icon={FileText} tone="slate" />
            <Tile label={t('AI matches')} value={s.matches} hint={t('{n} reports matched', { n: s.totals.matched })} to="/matches" icon={GitCompareArrows} tone="violet" />
            <Tile label={t('Items returned')} value={s.totals.returned} hint={t('{n}% of lost reports', { n: recoveryRate })} icon={CheckCircle2} tone="green" />
          </div>
          <div className="mb-6 grid gap-4 sm:grid-cols-3">
            <Tile compact label={t('Users')} value={s.users} hint={t('{n} blocked', { n: s.blocked })} to="/users" icon={Users} />
            <Tile compact label={t('Open flags')} value={s.open_flags} hint={t('Suspicious content reports')} to="/flags" icon={Flag} tone="red" />
            <Tile compact label={t('Pending requests')} value={s.pending_claims} hint={t('Waiting for the report owner')} to="/claims" icon={ShieldCheck} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <ChartCard
              className="lg:col-span-2"
              title={t('New reports — last 30 days')}
              right={<Legend items={[{ color: LOST, label: t('Lost') }, { color: FOUND, label: t('Found') }]} />}
            >
              <div className="h-72" dir="ltr">
                <ResponsiveContainer>
                  <AreaChart data={days} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="gLost" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={LOST} stopOpacity={0.22} />
                        <stop offset="100%" stopColor={LOST} stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="gFound" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={FOUND} stopOpacity={0.22} />
                        <stop offset="100%" stopColor={FOUND} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke={GRID} vertical={false} />
                    <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} interval={4} dy={6} />
                    <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
                    <Tooltip content={<ChartTooltip />} cursor={{ stroke: '#cbd5e1', strokeDasharray: '4 4' }} />
                    <Area type="monotone" dataKey="lost" name={t('Lost')} stroke={LOST} strokeWidth={2.25} fill="url(#gLost)" dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />
                    <Area type="monotone" dataKey="found" name={t('Found')} stroke={FOUND} strokeWidth={2.25} fill="url(#gFound)" dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#fff' }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </ChartCard>

            <ChartCard title={t('Most frequently lost items')}>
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
                      <Bar dataKey="lost" name={t('Lost reports')} fill={LOST} radius={[0, 6, 6, 0]} maxBarSize={22} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </ChartCard>

            <ChartCard title={t('Reports by city')} right={<Legend items={[{ color: LOST, label: t('Lost') }, { color: FOUND, label: t('Found') }]} />}>
              {s.by_city.length === 0 ? (
                <Empty>{t('No data yet.')}</Empty>
              ) : (
                <div className="h-72" dir="ltr">
                  <ResponsiveContainer>
                    <BarChart data={s.by_city.slice(0, 8).map((c) => ({ ...c, city: cityName(c.city) }))} margin={{ top: 0, right: 8, left: -20, bottom: 0 }} barGap={3}>
                      <CartesianGrid stroke={GRID} vertical={false} />
                      <XAxis dataKey="city" tick={AXIS} tickLine={false} axisLine={false} dy={6} />
                      <YAxis tick={AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
                      <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f1f5f9' }} />
                      <Bar dataKey="lost" name={t('Lost')} fill={LOST} radius={[6, 6, 0, 0]} maxBarSize={22} />
                      <Bar dataKey="found" name={t('Found')} fill={FOUND} radius={[6, 6, 0, 0]} maxBarSize={22} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </ChartCard>

            <section className="card overflow-hidden lg:col-span-2">
              <div className="flex items-center gap-2 border-b border-line px-5 py-4">
                <MapPin size={17} className="text-brand-500" aria-hidden />
                <h2 className="section-title">{t('City breakdown')}</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th className="th">{t('City')}</th>
                      <th className="th w-2/5">{t('Share')}</th>
                      <th className="th text-end">{t('Lost')}</th>
                      <th className="th text-end">{t('Found')}</th>
                      <th className="th text-end">{t('Total')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.by_city.map((c) => (
                      <tr key={c.city} className="tr-hover">
                        <td className="td font-medium">{cityName(c.city)}</td>
                        <td className="td">
                          <div className="flex h-2 w-full max-w-xs overflow-hidden rounded-full bg-slate-100" dir="ltr" title={`${c.count}`}>
                            <div className="h-full bg-lost" style={{ width: `${(c.lost / maxCity) * 100}%` }} />
                            <div className="h-full bg-found" style={{ width: `${(c.found / maxCity) * 100}%` }} />
                          </div>
                        </td>
                        <td className="td text-end tabular-nums text-lost">{c.lost}</td>
                        <td className="td text-end tabular-nums text-found">{c.found}</td>
                        <td className="td text-end font-semibold tabular-nums">{c.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {s.by_city.length === 0 && <Empty icon={MapPin}>{t('No data yet.')}</Empty>}
              </div>
            </section>
          </div>
        </>
      )}
    </>
  );
}
