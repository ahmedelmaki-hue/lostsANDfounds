import { ArrowLeftRight, CalendarDays, GitCompareArrows, MapPin, Sparkles } from 'lucide-react';
import type { Report } from '../lib/api';
import { fmtDateTime, useApi } from '../lib/hooks';
import { Badge, CardSkeleton, Empty, ErrorBox, PageHeader, ScoreBar, Thumb } from '../components/ui';
import { cityName, useLang } from '../lib/i18n';

interface Match {
  id: string;
  score: number;
  filter_score: number;
  ai_score: number | null;
  distance_km: number | null;
  day_gap: number | null;
  reasons: string;
  status: string;
  created_at: string;
  lost?: Report;
  found?: Report;
}

function Side({ r, type }: { r?: Report; type: 'lost' | 'found' }) {
  const { t } = useLang();
  return (
    <div className={`flex min-w-0 flex-1 items-center gap-3 rounded-xl border p-3 ${type === 'lost' ? 'border-orange-100 bg-orange-50/40' : 'border-teal-100 bg-teal-50/40'}`}>
      <Thumb src={r?.photo_urls[0]} className="h-14 w-14" />
      <div className="min-w-0">
        <Badge value={type} />
        {r ? (
          <>
            <div className="mt-1 truncate font-medium text-ink">{r.title}</div>
            <div className="truncate text-xs text-slate-500">
              {cityName(r.city) || '—'} · {r.event_date} · {r.owner.display_name ?? t('User')}
            </div>
          </>
        ) : (
          <div className="mt-1 text-sm text-slate-400">{t('(deleted)')}</div>
        )}
      </div>
    </div>
  );
}

export default function MatchesPage() {
  const { data, error, loading, reload } = useApi<Match[]>('/admin/matches');
  const { t } = useLang();
  return (
    <>
      <PageHeader title={t('AI matches')} subtitle={t('Pairs proposed by the hybrid pipeline (filters + Claude Haiku). Users decide; this view is for oversight.')} icon={GitCompareArrows} />
      <ErrorBox error={error} onRetry={reload} />
      <div className="space-y-3">
        {loading && !data && <CardSkeleton />}
        {data?.map((m) => (
          <article key={m.id} className="card p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              <div className="flex min-w-0 flex-1 flex-col items-stretch gap-2 sm:flex-row sm:items-center">
                <Side r={m.lost} type="lost" />
                <div className="grid h-8 w-8 shrink-0 place-items-center self-center rounded-full border border-line bg-white text-slate-400 shadow-card">
                  <ArrowLeftRight size={14} aria-hidden />
                </div>
                <Side r={m.found} type="found" />
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-2 border-t border-line pt-3 lg:w-64 lg:flex-col lg:items-start lg:gap-1.5 lg:border-s lg:border-t-0 lg:ps-5 lg:pt-0">
                <div className="flex w-full items-center justify-between gap-2">
                  <ScoreBar score={Number(m.score)} />
                  <Badge value={m.status} />
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Sparkles size={12} className="text-violet-500" aria-hidden />
                  {t('AI {ai} · filters {filters}', { ai: m.ai_score == null ? '—' : Math.round(Number(m.ai_score)), filters: Math.round(Number(m.filter_score)) })}
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-500">
                  <span className="flex items-center gap-1">
                    <MapPin size={12} aria-hidden />
                    {t('{km} km', { km: m.distance_km == null ? '?' : Number(m.distance_km).toFixed(1) })}
                  </span>
                  <span className="flex items-center gap-1">
                    <CalendarDays size={12} aria-hidden />
                    {t('{days} day(s)', { days: m.day_gap ?? '?' })}
                  </span>
                </div>
              </div>
            </div>
            {m.reasons && <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm leading-relaxed text-slate-600">{m.reasons}</p>}
            <p className="mt-2 text-xs tabular-nums text-slate-400">{fmtDateTime(m.created_at)}</p>
          </article>
        ))}
        {!loading && data?.length === 0 && (
          <div className="card">
            <Empty icon={GitCompareArrows} hint={t('Matches appear once reports are approved and analysed.')}>
              {t('No matches yet.')}
            </Empty>
          </div>
        )}
      </div>
    </>
  );
}
