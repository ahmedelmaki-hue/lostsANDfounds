import { haversineKm } from './filterScore.js';
import { combine, distanceFactor, type Contradictions, type Factor } from './weightedScore.js';

/**
 * Where an item was found may be the finder's home, so the exact place stays on the server.
 * Anything worked out from it tells where it is: a distance, a factor or a score that moves with
 * it, asked from a few points, gives the place back to the metre. So everything that is sent to a
 * person is computed from the middle of a fixed square of about 2 km that holds the place.
 * Rounding the result instead is not enough: the point of the search can be moved little by little
 * until the number changes.
 */
const CELL = 0.02; // degrees
const middle = (v: number) => (Math.floor(v / CELL) + 0.5) * CELL;

interface Place {
  lat?: number | null;
  lng?: number | null;
}

/** Kilometres from the person's own point to the square that holds the hidden place. */
export function publicDistanceKm(own: Place, hidden: Place): number | null {
  if (own.lat == null || own.lng == null || hidden.lat == null || hidden.lng == null) return null;
  return haversineKm(own.lat, own.lng, middle(hidden.lat), middle(hidden.lng));
}

interface StoredMatch {
  score: number | string;
  ai_score: number | string | null;
  day_gap: number | null;
  reasons: string | null;
}

/** A stored match as the owner of one of its two reports may see it. */
export function publicMatch(m: StoredMatch, own: Place, other: Place, radiusKm: number) {
  const km = publicDistanceKm(own, other);
  const distance_km = km == null ? null : Math.max(1, Math.round(km));
  const { factors, differ } = storedReasons(m.reasons);
  // Matches from before the weighted score: their sentence may name the distance, so it is left out.
  if (!factors) {
    const score = Math.round(Number(m.score));
    return { score, filter_score: score, ai_score: m.ai_score == null ? null : Math.round(Number(m.ai_score)), distance_km, reasons: '' };
  }
  delete factors.distance;
  if (km != null) factors.distance = Math.round(distanceFactor(km, radiusKm) * 100) / 100;
  const score = combine(factors, differ);
  return { score, filter_score: score, ai_score: null, distance_km, reasons: JSON.stringify({ v: 2, factors, distance_km, day_gap: m.day_gap }) };
}

function storedReasons(reasons: string | null): { factors: Partial<Record<Factor, number>> | null; differ: Contradictions } {
  const none = { factors: null, differ: {} };
  if (!reasons?.startsWith('{')) return none;
  try {
    const j = JSON.parse(reasons);
    return j?.v === 2 && j.factors ? { factors: { ...j.factors }, differ: { otherModel: j.other_model === true, otherDetail: j.other_detail === true } } : none;
  } catch {
    return none;
  }
}
