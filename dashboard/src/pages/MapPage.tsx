import { useState } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import { Loader2, Map as MapIcon } from 'lucide-react';
import type { Report } from '../lib/api';
import { fmtDate, useApi } from '../lib/hooks';
import { Badge, ErrorBox, PageHeader, Segmented } from '../components/ui';
import { categoryName, cityName, useLang } from '../lib/i18n';

const LIBYA_CENTER: [number, number] = [31.5, 16.5];
const COLORS = { lost: '#c2410c', found: '#0f766e' };

export default function MapPage() {
  const [status, setStatus] = useState('');
  const { data, error, loading, reload } = useApi<{ items: Report[] }>(`/admin/reports?limit=500${status ? `&status=${status}` : ''}`);
  const points = (data?.items ?? []).filter((r) => r.lat != null && r.lng != null);
  const { t, lang } = useLang();
  const lost = points.filter((p) => p.type === 'lost').length;

  return (
    <>
      <PageHeader
        title={t('Map')}
        subtitle={t('{n} report(s) with a location', { n: points.length })}
        icon={MapIcon}
        actions={
          <Segmented
            label={t('Status')}
            value={status}
            onChange={setStatus}
            options={[
              { value: '', label: t('All statuses') },
              { value: 'pending', label: t('Pending') },
              { value: 'approved', label: t('Approved') },
              { value: 'matched', label: t('Matched') },
              { value: 'returned', label: t('Returned') },
            ]}
          />
        }
      />
      <ErrorBox error={error} onRetry={reload} />
      <div className="card relative h-[calc(100vh-240px)] min-h-[420px] overflow-hidden" dir="ltr">
        <MapContainer center={LIBYA_CENTER} zoom={6} className="z-0 h-full w-full">
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {points.map((r) => (
            <CircleMarker
              key={r.id}
              center={[r.lat!, r.lng!]}
              radius={8}
              pathOptions={{ color: '#ffffff', weight: 2, fillColor: COLORS[r.type], fillOpacity: 0.9 }}
            >
              <Popup>
                <div className="w-52 space-y-1.5" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
                  {r.photo_urls[0] && <img src={r.photo_urls[0]} alt="" className="mb-1 h-28 w-full rounded-lg object-cover" />}
                  <div className="font-semibold text-ink">{r.title}</div>
                  <div className="flex gap-1">
                    <Badge value={r.type} />
                    <Badge value={r.status} />
                  </div>
                  <div className="text-xs text-slate-600">
                    {categoryName(r.category)} · {fmtDate(r.event_date)} · {cityName(r.city)}
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          ))}
        </MapContainer>

        <div className="pointer-events-none absolute bottom-4 left-4 z-[500] flex flex-col gap-2" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
          <div className="pointer-events-auto flex items-center gap-4 rounded-xl border border-line bg-white/95 px-3.5 py-2 text-sm shadow-raised backdrop-blur">
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full ring-2 ring-white" style={{ background: COLORS.lost }} /> {t('Lost')}
              <span className="font-semibold tabular-nums">{lost}</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full ring-2 ring-white" style={{ background: COLORS.found }} /> {t('Found')}
              <span className="font-semibold tabular-nums">{points.length - lost}</span>
            </span>
          </div>
        </div>
        {loading && (
          <div className="absolute end-4 top-4 z-[500] flex items-center gap-2 rounded-lg border border-line bg-white/95 px-3 py-1.5 text-xs text-slate-600 shadow-raised" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
            <Loader2 size={13} className="animate-spin" aria-hidden /> {t('Loading…')}
          </div>
        )}
      </div>
    </>
  );
}
