import { useState } from 'react';
import { BellRing, CalendarDays, Check, CircleCheck, Eye, GitCompareArrows, MapPin, Minus, X } from 'lucide-react';
import type { Report } from '../lib/api';
import { fmtAgo, useApi } from '../lib/hooks';
import { Badge, CardSkeleton, Empty, ErrorBox, PageHeader, Segmented, StatCard, Thumb } from '../components/ui';
import { cityName, useLang, valueLabel } from '../lib/i18n';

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

/** The weighted score of the proposal: weight and value (0..1) of each factor. */
const FACTORS: [key: string, label: string, weight: number][] = [
  ['category', 'Kind of item', 30],
  ['colour', 'Colour', 20],
  ['brand', 'Brand', 15],
  ['distance', 'Distance', 15],
  ['time', 'Time', 10],
  ['marks', 'Marks', 10],
];

/** matches.reasons as {"v":2,"factors":{...}}, or null for an older match with a sentence. */
function parseFactors(reasons: string): Record<string, number> | null {
  if (!reasons?.startsWith('{')) return null;
  try {
    const j = JSON.parse(reasons);
    return j?.v === 2 && j.factors ? j.factors : null;
  } catch {
    return null;
  }
}

function FactorList({ factors }: { factors: Record<string, number> }) {
  const { t } = useLang();
  return (
    <div className="flex flex-wrap gap-1.5">
      {FACTORS.filter(([k]) => factors[k] !== undefined).map(([k, label, weight]) => {
        const v = factors[k];
        const tone = v >= 1 ? 'bg-teal-50 text-teal-800 ring-teal-200' : v > 0 ? 'bg-slate-50 text-slate-700 ring-slate-200' : 'bg-red-50 text-red-700 ring-red-200';
        const Icon = v >= 1 ? Check : v > 0 ? Minus : X;
        return (
          <span key={k} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${tone}`}>
            <Icon size={12} aria-hidden />
            {t(label)} <span className="tabular-nums opacity-70">{Math.round(v * weight)}/{weight}</span>
          </span>
        );
      })}
    </div>
  );
}

function Side({ r, type }: { r?: Report; type: 'lost' | 'found' }) {
  const { t } = useLang();
  return (
    <div className={`flex min-w-0 flex-1 items-center gap-3 rounded-[18px] p-3 ${type === 'lost' ? 'bg-orange-50/70' : 'bg-teal-50/70'}`}>
      <Thumb src={r?.photo_urls[0]} category={r?.category} type={type} className="h-12 w-12" />
      <div className="min-w-0">
        <div className={`text-[11px] font-semibold ${type === 'lost' ? 'text-lost' : 'text-found'}`}>{valueLabel(type)}</div>
        {r ? (
          <>
            <div className="truncate font-bold text-ink">{r.title}</div>
            <div className="truncate text-xs text-slate-500">
              {r.address_text || cityName(r.city) || '—'} · {r.owner.display_name ?? t('User')}
            </div>
          </>
        ) : (
          <div className="text-sm text-slate-400">{t('(deleted)')}</div>
        )}
      </div>
    </div>
  );
}

function Score({ m }: { m: Match }) {
  const { t } = useLang();
  const s = Math.round(Number(m.score));
  const strong = s >= 80;
  return (
    <div className="flex w-full shrink-0 flex-col gap-1.5 lg:w-44">
      <div className="flex items-baseline justify-between gap-2">
        <span className={`text-xl font-bold tabular-nums ${strong ? 'text-violet-700' : 'text-amber-700'}`}>{s}%</span>
        <span className="text-[11px] text-slate-500">{t(strong ? 'Users notified' : 'No notification')}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-500/12">
        <div className={`h-full rounded-full ${strong ? 'bg-violet-500' : 'bg-amber-500'}`} style={{ width: `${Math.min(100, s)}%` }} />
      </div>
      <div className="flex items-center gap-3 text-[11px] text-slate-500">
        <span className="flex items-center gap-1">
          <MapPin size={11} aria-hidden />
          {t('{km} km', { km: m.distance_km == null ? '?' : Number(m.distance_km).toFixed(1) })}
        </span>
        <span className="flex items-center gap-1">
          <CalendarDays size={11} aria-hidden />
          {t('{days} day(s)', { days: m.day_gap ?? '?' })}
        </span>
      </div>
    </div>
  );
}

export default function MatchesPage() {
  const { data, error, loading, reload } = useApi<Match[]>('/admin/matches');
  const [band, setBand] = useState<'all' | 'strong' | 'possible'>('all');
  const { t } = useLang();

  const all = data ?? [];
  const strong = all.filter((m) => Number(m.score) >= 80);
  const possible = all.filter((m) => Number(m.score) < 80);
  const shown = band === 'strong' ? strong : band === 'possible' ? possible : all;

  return (
    <>
      <PageHeader
        title={t('Matches')}
        subtitle={t('Pairs proposed by the hybrid pipeline: Claude Haiku extracts attributes, the weighted score ranks them. Users decide; this view is for oversight.')}
        actions={
          <Segmented
            label={t('Score')}
            value={band}
            onChange={setBand}
            options={[
              { value: 'all', label: t('All'), count: data ? all.length : undefined },
              { value: 'strong', label: t('80% and above'), count: data ? strong.length : undefined },
              { value: 'possible', label: t('50 to 79%'), count: data ? possible.length : undefined },
            ]}
          />
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={GitCompareArrows} value={data ? all.length : '—'} label={t('All matches')} />
        <StatCard icon={BellRing} tone="violet" value={data ? strong.length : '—'} label={t('Strong (80%+)')} hint={t('Both users get a notification')} />
        <StatCard icon={Eye} tone="amber" value={data ? possible.length : '—'} label={t('Possible (50–79%)')} hint={t('Shown without a notification')} />
        <StatCard icon={CircleCheck} tone="teal" value={data ? all.filter((m) => m.status === 'confirmed').length : '—'} label={t('Confirmed by users')} />
      </div>

      <ErrorBox error={error} onRetry={reload} />
      <div className="space-y-3">
        {loading && !data && <CardSkeleton />}
        {shown.map((m) => {
          const factors = parseFactors(m.reasons);
          return (
            <article key={m.id} className="card p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                <Side r={m.lost} type="lost" />
                <Score m={m} />
                <Side r={m.found} type="found" />
                <div className="flex shrink-0 items-center justify-between gap-2 lg:w-28 lg:flex-col lg:items-end">
                  <Badge value={m.status} />
                  <span className="text-[11px] text-slate-400">{fmtAgo(m.created_at)}</span>
                </div>
              </div>
              {factors ? (
                <div className="mt-3">
                  <FactorList factors={factors} />
                </div>
              ) : m.reasons ? (
                <p className="mt-3 glass-well rounded-2xl px-3 py-2 text-sm leading-relaxed text-slate-600">{m.reasons}</p>
              ) : null}
            </article>
          );
        })}
        {!loading && data && shown.length === 0 && (
          <div className="card">
            <Empty icon={GitCompareArrows} hint={all.length === 0 ? t('Matches appear once reports are approved and analysed.') : undefined}>
              {t('No matches yet.')}
            </Empty>
          </div>
        )}
      </div>
    </>
  );
}
