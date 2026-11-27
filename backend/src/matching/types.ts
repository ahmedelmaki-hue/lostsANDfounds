import type { ItemAttributes } from '../ai/schemas.js';

/** The public view of a report that the matching engine and the AI work with.
 *  Confidential ownership-verification details are deliberately NOT part of it. */
export interface MatchableReport {
  id: string;
  type: 'lost' | 'found';
  title: string;
  description: string;
  category: string;
  color?: string | null;
  brand?: string | null;
  event_date: string; // YYYY-MM-DD
  lat?: number | null;
  lng?: number | null;
  city?: string | null;
  address_text?: string | null;
  ai_attributes?: ItemAttributes | null;
}

export interface CandidateContext {
  report: MatchableReport;
  distanceKm: number | null;
  /** Days between "lost" and "found" (positive = found after it was lost). */
  dayGap: number;
}

export interface ScoredCandidate extends CandidateContext {
  filterScore: number; // 0..100
  aiScore: number | null; // 0..100, null when the AI step did not run
  score: number; // final 0..100
  reasons: string;
}
