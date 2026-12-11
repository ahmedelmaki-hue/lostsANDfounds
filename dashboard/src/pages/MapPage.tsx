import { useState } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer, ZoomControl } from 'react-leaflet';
import { ChevronLeft, Loader2 } from 'lucide-react';
import type { Report } from '../lib/api';
import { fmtAgo, useApi } from '../lib/hooks';
import { Badge, ErrorBox, PageHeader, Segmented, Thumb } from '../components/ui';
import { useLang, valueLabel } from '../lib/i18n';
import { ReportDrawer } from './Reports';

// The service covers Tripoli only.
const TRIPOLI_CENTER: [number, number] = [32.8872, 13.1913];
const COLORS = { lost: '#c2410c', found: '#0f766e' };
const STATUSES = ['pending', 'approved', 'matched', 'returned', 'rejected', 'closed'] as const;
const STATUS_DOT: Record<string, string> = {
  pending: 'bg-amber-500',
  approved: 'bg-emerald-500',
  matched: 'bg-violet-500',
  returned: 'bg-sky-500',
  rejected: 'bg-red-500',
  closed: 'bg-slate-400',
};

/**
 * Administrators see exact locations (needed for moderation, spotting spam
 * clusters and analysing where items get lost). End users never do.
 * By default only active reports are shown, so rejected content (spam,
 * blocked accounts) does not clutter the map.
 */
export default function MapPage() {
  const [type, setType] = useState<'' | 'lost' | 'found'>('');
  const [shownStatuses, setShownStatuses] = useState<Set<string>>(() => new Set(['pending', 'approved', 'matched']));
  const [selected, setSelected] = useState<string | null>(null);
  const { data, error, loading, reload } = useApi<{ items: Report[] }>('/admin/reports?limit=500');
  const { t, lang } = useLang();

  const located = (data?.items ?? []).filter((r) => r.lat != null && r.lng != null);
  const ofType = located.filter((r) => !type || r.type === type);
  const points = ofType.filter((r) => shownStatuses.has(r.status));
  const lost = points.filter((p) => p.type === 'lost').length;
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  const toggleStatus = (s: string) =>
    setShownStatuses((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });

  return (
    <>
      <PageHeader
        title={t('Map')}
        subtitle={t('{n} report(s) with a location', { n: points.length })}
        actions={
          <div className="flex items-center gap-4 rounded-full border border-white/80 bg-white/75 px-4 py-2 text-sm shadow-card">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS.lost }} /> {t('Lost')}
              <span className="font-bold tabular-nums">{lost}</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS.found }} /> {t('Found')}
              <span className="font-bold tabular-nums">{points.length - lost}</span>
            </span>
          </div>
        }
      />
      <ErrorBox error={error} onRetry={reload} />
      <div className="card relative h-[calc(100vh-250px)] min-h-[460px] overflow-hidden p-0" dir="ltr">
        <MapContainer center={TRIPOLI_CENTER} zoom={12} zoomControl={false} className="z-0 h-full w-full">
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <ZoomControl position={lang === 'ar' ? 'bottomleft' : 'bottomright'} />
          {points.map((r) => (
            <CircleMarker key={r.id} center={[r.lat!, r.lng!]} radius={9} pathOptions={{ color: '#ffffff', weight: 3, fillColor: COLORS[r.type], fillOpacity: 0.95 }}>
              <Popup>
                <div className="w-60" dir={dir}>
                  <div className="flex items-center gap-3">
                    <Thumb src={r.photo_urls[0]} category={r.category} type={r.type} className="h-12 w-12" />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-ink">{r.title}</div>
                      <div className={`text-xs font-medium ${r.type === 'lost' ? 'text-lost' : 'text-found'}`}>
                        {valueLabel(r.type)} · {fmtAgo(r.created_at)}
                      </div>
                    </div>
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <Badge value={r.status} />
                    <button type="button" className="flex cursor-pointer items-center gap-1 text-xs font-semibold text-brand-500 hover:text-brand-700" onClick={() => setSelected(r.id)}>
                      {t('Open details')}
                      <ChevronLeft size={14} className="ltr:rotate-180" aria-hidden />
                    </button>
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          ))}
        </MapContainer>

        {/* Filters */}
        <div className={`glass absolute top-4 z-[500] w-60 rounded-[22px] p-3 ${lang === 'ar' ? 'right-4' : 'left-4'}`} dir={dir}>
          <div className="mb-1.5 px-1 text-xs font-semibold text-slate-500">{t('Type')}</div>
          <Segmented
            label={t('Type')}
            value={type}
            onChange={setType}
            options={[
              { value: '', label: t('All') },
              { value: 'lost', label: t('Lost'), tone: 'text-lost font-semibold' },
              { value: 'found', label: t('Found'), tone: 'text-found font-semibold' },
            ]}
          />
          <div className="mb-1.5 mt-3 px-1 text-xs font-semibold text-slate-500">{t('Status')}</div>
          <ul className="space-y-1">
            {STATUSES.map((s) => {
              const n = ofType.filter((r) => r.status === s).length;
              const on = shownStatuses.has(s);
              return (
                <li key={s}>
                  <label className={`flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-sm transition ${on ? 'bg-white shadow-card' : 'hover:bg-white/60'}`}>
                    <input type="checkbox" className="h-4 w-4 cursor-pointer rounded accent-ink" checked={on} onChange={() => toggleStatus(s)} />
                    <span className={`h-2 w-2 rounded-full ${STATUS_DOT[s]}`} aria-hidden />
                    <span className="flex-1 text-ink">{valueLabel(s)}</span>
                    <span className="text-xs font-semibold tabular-nums text-slate-500">{n}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>

        {loading && (
          <div className={`absolute top-4 z-[500] flex items-center gap-2 rounded-full border border-white bg-white/95 px-3 py-1.5 text-xs text-slate-600 shadow-raised ${lang === 'ar' ? 'left-4' : 'right-4'}`} dir={dir}>
            <Loader2 size={13} className="animate-spin" aria-hidden /> {t('Loading…')}
          </div>
        )}
      </div>

      {/* Same review panel as the Reports page; approving or rejecting refreshes the map. */}
      <ReportDrawer id={selected} onClose={() => setSelected(null)} onChanged={reload} />
    </>
  );
}
