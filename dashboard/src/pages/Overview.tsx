import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Copy, Download, FileText, Flag, PackageCheck, Search, Sparkles, Users, type LucideIcon } from 'lucide-react';
import type { Report, Stats } from '../lib/api';
import { fmtDate, useApi } from '../lib/hooks';
import { cityName, dateLocale, useLang } from '../lib/i18n';
import { Badge, Empty, ErrorBox, PageHeader, Thumb, TypeText } from '../components/ui';
import { useAuth } from '../lib/auth';
import { CountUp } from '../components/CountUp';
import { AreasCard, CategoriesCard, RecoveryCard, WaitingCard, WeekCard } from '../components/overviewCharts';

/** One of the four number tiles; `highlight` is the blue "returned" tile. */
function Kpi({ label, value, hint, icon: Icon, to, highlight = false }: { label: string; value: number; hint: string; icon: LucideIcon; to?: string; highlight?: boolean }) {
  const body = (
    <div className={`flex h-full min-h-[132px] flex-col justify-between gap-3 rounded-[28px] p-4 sm:p-5 ${highlight ? 'glass-brand text-white' : 'glass-card card-hover text-ink'}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[15px] font-semibold">{label}</span>
        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-[11px] ${highlight ? 'bg-white/15' : 'glass-well'}`}>
          <Icon size={18} aria-hidden />
        </span>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1.5">
        <span className="text-4xl font-bold leading-none tabular-nums sm:text-[42px]">
          <CountUp value={value} />
        </span>
        <span className={`text-[13px] ${highlight ? 'text-white' : 'text-slate-500'}`}>{hint}</span>
      </div>
    </div>
  );
  return to ? (
    <Link to={to} className="block rounded-3xl">
      {body}
    </Link>
  ) : (
    body
  );
}

function Shortcut({ to, icon: Icon, tone, title, hint }: { to: string; icon: LucideIcon; tone: string; title: string; hint: string }) {
  return (
    <Link to={to} className="flex min-h-[88px] items-center gap-3.5 glass-card card-hover rounded-[28px] px-5">
      <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-[14px] ${tone}`}>
        <Icon size={22} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold text-ink">{title}</span>
        <span className="block truncate text-[13px] text-slate-500">{hint}</span>
      </span>
      <ArrowLeft size={20} className="shrink-0 ltr:rotate-180" aria-hidden />
    </Link>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-4 md:space-y-5" aria-hidden>
      <div className="grid grid-cols-2 gap-4 md:gap-5 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="skeleton h-[132px] rounded-3xl" />
        ))}
      </div>
      <div className="skeleton h-[480px] rounded-[28px]" />
      <div className="skeleton h-[340px] rounded-[28px]" />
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
  const { isManager } = useAuth();
  const { data: s, error, loading, reload } = useApi<Stats>('/admin/stats');
  const latest = useApi<{ items: Report[] }>('/admin/reports?limit=6');
  const { t, lang } = useLang();
  const navigate = useNavigate();
  const [q, setQ] = useState('');

  const recoveryRate = s?.totals.lost ? Math.round((s.totals.returned_lost / s.totals.lost) * 100) : 0;
  const flags = s ? s.open_flags + (s.open_user_reports ?? 0) : 0;
  const queue = s
    ? [
        { label: t('New reports'), n: s.totals.pending, to: '/reports?status=pending' },
        { label: t('Flagged content'), n: flags, to: '/flags' },
        { label: t('Possible duplicates'), n: s.open_duplicates ?? 0, to: '/duplicates' },
        // Published before the AI saw a card in the photo, or waiting with it: hidden until someone decides.
        ...(s.photos_to_check ? [{ label: t('Photos to check'), n: s.photos_to_check, to: '/reports?status=all&photos=hidden' }] : []),
      ]
    : [];
  const isToday = (d: string) => new Date(d).toDateString() === new Date().toDateString();

  return (
    <>
      <PageHeader
        title={t('Administration')}
        actions={
          s && (
            <button className="btn-primary btn-lg" onClick={() => downloadCsv(s.by_day)}>
              <Download size={16} aria-hidden /> {t('Export')}
            </button>
          )
        }
      />
      <ErrorBox error={error} onRetry={reload} />
      {loading && !s && <OverviewSkeleton />}
      {s && (
        // Container queries: the room beside the side menu decides the columns, not the window.
        <div className="@container space-y-4 md:space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:gap-5 @min-[860px]:grid-cols-4">
            <Kpi highlight label={t('Returned to owners')} value={s.totals.returned_items} hint={t('{n}% of lost reports', { n: recoveryRate })} icon={PackageCheck} />
            <Kpi label={t('Total reports')} value={s.totals.reports} hint={t('{lost} lost · {found} found', { lost: s.totals.lost, found: s.totals.found })} icon={FileText} to="/reports?status=all" />
            <Kpi label={t('Matches')} value={s.matches} hint={t('{n} reports matched', { n: s.totals.matched })} icon={Sparkles} to="/matches" />
            <Kpi label={t('Users')} value={s.users} hint={t('{n} blocked', { n: s.blocked })} icon={Users} to={isManager ? '/users' : undefined} />
          </div>

          <section className="glass-card rounded-[28px] p-5 sm:p-6">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
              <h2 className="section-title">{t('Latest reports')}</h2>
              <div className="flex w-full items-center gap-2.5 sm:w-auto">
                <form
                  role="search"
                  className="relative min-w-0 flex-1 sm:w-80 sm:flex-none"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (q.trim()) navigate(`/reports?status=all&q=${encodeURIComponent(q.trim())}`);
                  }}
                >
                  <Search size={17} className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden />
                  <input
                    className="input min-h-11 rounded-full ps-10 placeholder:text-slate-500"
                    type="search"
                    placeholder={t('Search reports')}
                    aria-label={t('Search reports')}
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                  />
                </form>
                <Link to="/reports?status=all" className="btn min-h-11 glass-btn font-bold text-brand-600 hover:bg-white/90">
                  {t('View all')}
                </Link>
              </div>
            </div>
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
                        <div className="flex items-center gap-3">
                          <Thumb src={r.photo_urls[0]} hidden={r.photo_check === 'hidden'} category={r.category} type={r.type} className="h-[42px] w-[42px]" />
                          <span className="max-w-[260px] truncate text-[15px] font-semibold text-ink xl:max-w-[420px]">{r.title}</span>
                        </div>
                      </td>
                      <td className="td whitespace-nowrap">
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
          </section>

          <div className="grid gap-4 md:gap-5 @min-[620px]:grid-cols-2 @min-[1060px]:grid-cols-[29fr_30fr_52fr]">
            <WaitingCard queue={queue} />
            <RecoveryCard totals={s.totals} pendingClaims={s.pending_claims} />
            <div className="min-w-0 *:h-full @min-[620px]:col-span-2 @min-[1060px]:col-span-1">
              <WeekCard byDay={s.by_day} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 md:gap-5">
            <Shortcut to="/duplicates" icon={Copy} tone="bg-violet-100 text-violet-700" title={t('Possible duplicates')} hint={t('{n} waiting for a decision', { n: s.open_duplicates ?? 0 })} />
            <Shortcut to="/flags" icon={Flag} tone="bg-red-100 text-red-700" title={t('Flagged content')} hint={t('{n} waiting for a decision', { n: flags })} />
          </div>

          {/* The service covers Tripoli only: reports are broken down by area of the city. */}
          <div className="grid gap-4 md:gap-5 @min-[900px]:grid-cols-[3fr_2fr]">
            {s.by_area && <AreasCard areas={s.by_area} />}
            <CategoriesCard data={s.by_category} />
          </div>
        </div>
      )}
    </>
  );
}
