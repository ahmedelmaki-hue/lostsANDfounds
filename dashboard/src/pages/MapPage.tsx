import { useMemo, useState } from 'react';
import { divIcon } from 'leaflet';
import { CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents, ZoomControl } from 'react-leaflet';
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

/** Pins are 21 px wide, 32 with a number: centres closer than this cover much of each other. */
const PIN = 28;
type Pin = { at: [number, number]; reports: Report[] };

/**
 * Puts reports whose pins would cover each other, at this zoom, behind one pin. Every report is in
 * exactly one of them, so the numbers on the map add up to the count above it.
 */
function groupPins(points: Report[], px: (lat: number, lng: number) => { x: number; y: number }): Pin[] {
  const pins: (Pin & { x: number; y: number })[] = [];
  for (const r of points) {
    const { x, y } = px(r.lat!, r.lng!);
    const near = pins.find((p) => Math.hypot(p.x - x, p.y - y) < PIN);
    if (near) near.reports.push(r);
    else pins.push({ at: [r.lat!, r.lng!], reports: [r], x, y });
  }
  return pins;
}

/** A pin with the number of its reports: in their colour, or half and half when both kinds are there. */
function numberIcon(reports: Report[]) {
  const lost = reports.filter((r) => r.type === 'lost').length;
  const fill = !lost ? COLORS.found : lost === reports.length ? COLORS.lost : `linear-gradient(90deg, ${COLORS.lost} 50%, ${COLORS.found} 50%)`;
  return divIcon({
    className: '',
    iconSize: [32, 32],
    html: `<span style="display:grid;place-items:center;width:32px;height:32px;border-radius:50%;border:3px solid #fff;background:${fill};color:#fff;font:700 13px var(--font-sans);text-shadow:0 0 3px rgb(0 0 0/.55);box-shadow:0 1px 4px rgb(0 0 0/.3)">${reports.length}</span>`,
  });
}

/** One report in a pin's popup. */
function PinReport({ r, onOpen }: { r: Report; onOpen: (id: string) => void }) {
  const { t } = useLang();
  return (
    <div>
      <div className="flex items-center gap-3">
        <Thumb src={r.photo_urls[0]} hidden={r.photo_check === 'hidden'} category={r.category} type={r.type} className="h-12 w-12" />
        <div className="min-w-0">
          <div className="truncate text-sm font-bold text-ink">{r.title}</div>
          <div className={`text-xs font-medium ${r.type === 'lost' ? 'text-lost' : 'text-found'}`}>
            {valueLabel(r.type)} · {fmtAgo(r.created_at)}
          </div>
        </div>
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <Badge value={r.status} />
        <button type="button" className="flex cursor-pointer items-center gap-1 text-xs font-semibold text-brand-500 hover:text-brand-700" onClick={() => onOpen(r.id)}>
          {t('Open details')}
          <ChevronLeft size={14} className="ltr:rotate-180" aria-hidden />
        </button>
      </div>
    </div>
  );
}

/** The pins, grouped again after each zoom. */
function Pins({ points, dir, onOpen }: { points: Report[]; dir: string; onOpen: (id: string) => void }) {
  const { t } = useLang();
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const pins = useMemo(() => groupPins(points, (lat, lng) => map.project([lat, lng], zoom)), [points, map, zoom]);
  return pins.map(({ at, reports }) => {
    const popup = (
      <Popup>
        {/* text-start: Leaflet sets every popup to the left. */}
        <div className="w-60 text-start" dir={dir}>
          {reports.length > 1 && <div className="mb-2 pr-4 text-sm font-bold text-ink">{t('{n} reports here', { n: reports.length })}</div>}
          <div className={reports.length > 1 ? 'max-h-64 divide-y divide-line overflow-y-auto pe-1 [&>*]:py-3 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0' : ''}>
            {reports.map((r) => (
              <PinReport key={r.id} r={r} onOpen={onOpen} />
            ))}
          </div>
        </div>
      </Popup>
    );
    return reports.length === 1 ? (
      <CircleMarker key={reports[0].id} center={at} radius={9} pathOptions={{ color: '#ffffff', weight: 3, fillColor: COLORS[reports[0].type], fillOpacity: 0.95 }}>
        {popup}
      </CircleMarker>
    ) : (
      <Marker key={`${reports[0].id}-${reports.length}`} position={at} icon={numberIcon(reports)} title={t('{n} reports here', { n: reports.length })}>
        {popup}
      </Marker>
    );
  });
}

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

  const ofType = useMemo(() => (data?.items ?? []).filter((r) => r.lat != null && r.lng != null && (!type || r.type === type)), [data, type]);
  const points = useMemo(() => ofType.filter((r) => shownStatuses.has(r.status)), [ofType, shownStatuses]);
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
        actions={
          <div className="flex items-center gap-4 glass-card rounded-full px-4 py-2 text-sm">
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
          <Pins points={points} dir={dir} onOpen={setSelected} />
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
                  <label className={`flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-sm transition ${on ? 'bg-white/60' : 'hover:bg-white/40'}`}>
                    <input type="checkbox" className="h-4 w-4 cursor-pointer rounded accent-brand-500" checked={on} onChange={() => toggleStatus(s)} />
                    <span className="flex-1 text-ink">{valueLabel(s)}</span>
                    <span className="text-xs font-semibold tabular-nums text-slate-500">{n}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>

        {loading && (
          <div className={`absolute top-4 z-[500] flex items-center gap-2 glass rounded-full px-3 py-1.5 text-xs text-slate-600 ${lang === 'ar' ? 'left-4' : 'right-4'}`} dir={dir}>
            <Loader2 size={13} className="animate-spin" aria-hidden /> {t('Loading…')}
          </div>
        )}
      </div>

      {/* Same review panel as the Reports page; approving or rejecting refreshes the map. */}
      <ReportDrawer id={selected} onClose={() => setSelected(null)} onChanged={reload} />
    </>
  );
}
