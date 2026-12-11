import { distanceKm } from './serviceArea.js';

/**
 * Areas of Greater Tripoli for the dashboard statistics. A report belongs to the
 * area whose centre is nearest to its map point (approximate: near a boundary it
 * can fall in the neighbouring area). Centres are approximate and easy to adjust.
 */
export const TRIPOLI_AREAS = [
  { slug: 'old_city', ar: 'المدينة القديمة', en: 'Old City', lat: 32.896, lng: 13.179 },
  { slug: 'dahra', ar: 'الظهرة', en: 'Al-Dahra', lat: 32.893, lng: 13.196 },
  { slug: 'ben_ashour', ar: 'بن عاشور', en: 'Ben Ashour', lat: 32.879, lng: 13.201 },
  { slug: 'dahmani', ar: 'زاوية الدهماني', en: 'Zawiyat al-Dahmani', lat: 32.892, lng: 13.21 },
  { slug: 'fashloum', ar: 'فشلوم', en: 'Fashloum', lat: 32.885, lng: 13.218 },
  { slug: 'nofliyin', ar: 'النوفليين', en: 'Al-Nofliyin', lat: 32.886, lng: 13.229 },
  { slug: 'souq_aljuma', ar: 'سوق الجمعة', en: 'Souq al-Juma', lat: 32.89, lng: 13.25 },
  { slug: 'arada', ar: 'عرادة', en: 'Arada', lat: 32.875, lng: 13.262 },
  { slug: 'tajoura', ar: 'تاجوراء', en: 'Tajoura', lat: 32.882, lng: 13.35 },
  { slug: 'furnaj', ar: 'الفرناج والجامعة', en: 'Al-Furnaj & University', lat: 32.858, lng: 13.218 },
  { slug: 'ain_zara', ar: 'عين زارة', en: 'Ain Zara', lat: 32.81, lng: 13.25 },
  { slug: 'salah_aldin', ar: 'صلاح الدين', en: 'Salah al-Din', lat: 32.835, lng: 13.2 },
  { slug: 'hadba', ar: 'الهضبة', en: 'Al-Hadba', lat: 32.845, lng: 13.18 },
  { slug: 'abu_salim', ar: 'أبوسليم', en: 'Abu Salim', lat: 32.86, lng: 13.172 },
  { slug: 'gurji', ar: 'قرجي', en: 'Gurji', lat: 32.865, lng: 13.145 },
  { slug: 'andalus', ar: 'حي الأندلس', en: 'Hay al-Andalus', lat: 32.874, lng: 13.13 },
  { slug: 'gargaresh', ar: 'قرقارش', en: 'Gargaresh', lat: 32.862, lng: 13.105 },
  { slug: 'siraj', ar: 'السراج', en: 'Al-Siraj', lat: 32.84, lng: 13.095 },
  { slug: 'janzour', ar: 'جنزور', en: 'Janzour', lat: 32.83, lng: 13.01 },
  { slug: 'airport_road', ar: 'طريق المطار', en: 'Airport Road', lat: 32.78, lng: 13.17 },
  { slug: 'qasr_ben_ghashir', ar: 'قصر بن غشير', en: 'Qasr Ben Ghashir', lat: 32.69, lng: 13.18 },
] as const;

export type TripoliArea = (typeof TRIPOLI_AREAS)[number];

/** The area nearest to a map point, or null when the report has no location. */
export function nearestArea(p: { lat: number | null; lng: number | null }): TripoliArea | null {
  if (p.lat == null || p.lng == null) return null;
  const pt = { lat: p.lat, lng: p.lng };
  let best: TripoliArea | null = null;
  let bestKm = Infinity;
  for (const a of TRIPOLI_AREAS) {
    const km = distanceKm(pt, a);
    if (km < bestKm) [best, bestKm] = [a, km];
  }
  return best;
}

export type AreaStat = { area: string; name_ar: string; name_en: string; count: number; lost: number; found: number };

/** Reports per area, most first. Reports without a location are counted as "unknown". */
export function statsByArea(rows: { type: string; lat: number | null; lng: number | null }[]): AreaStat[] {
  const out = new Map<string, AreaStat>();
  for (const r of rows) {
    const a = nearestArea(r);
    const key = a?.slug ?? 'unknown';
    const s = out.get(key) ?? { area: key, name_ar: a?.ar ?? 'بدون موقع', name_en: a?.en ?? 'No location', count: 0, lost: 0, found: 0 };
    s.count++;
    if (r.type === 'lost') s.lost++;
    else if (r.type === 'found') s.found++;
    out.set(key, s);
  }
  return [...out.values()].sort((x, y) => y.count - x.count);
}
