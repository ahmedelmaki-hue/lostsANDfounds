import { createClient } from '@supabase/supabase-js';
import { currentLang, translate } from './i18n';

export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL ?? '', import.meta.env.VITE_SUPABASE_ANON_KEY ?? '');

const API = (import.meta.env.VITE_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

/** Sent when the server refuses the session: it ended elsewhere, e.g. the manager gave a new password. */
export const SESSION_REFUSED = 'session-refused';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      'Accept-Language': currentLang(),
      ...(data.session ? { Authorization: `Bearer ${data.session.access_token}` } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => ({}));
  if (res.status === 401 && data.session) window.dispatchEvent(new Event(SESSION_REFUSED));
  if (!res.ok) throw new ApiError(res.status, json.error ? translate(json.error) : translate('Request failed ({status})', { status: res.status }));
  return json as T;
}

// ---------- shared types ----------
export interface Report {
  id: string;
  type: 'lost' | 'found';
  title: string;
  description: string;
  category: string;
  color: string | null;
  brand: string | null;
  event_date: string;
  city: string | null;
  address_text: string | null;
  lat: number | null;
  lng: number | null;
  status: 'pending' | 'approved' | 'rejected' | 'matched' | 'returned' | 'closed';
  ai_status: 'pending' | 'done' | 'failed' | 'skipped';
  ai_attributes: null | {
    item_type: string;
    /** Arabic texts for display (missing on reports the AI read before it wrote them). */
    item_type_ar?: string | null;
    distinguishing_marks_ar?: string[] | null;
    photo_issue_ar?: string | null;
    colors: string[];
    brand: string | null;
    model: string | null;
    summary_en: string;
    summary_ar: string;
    keywords_en?: string[];
    keywords_ar?: string[];
    distinguishing_marks?: string[];
    contains_sensitive_document?: boolean;
    /** false = the photo does not show the reported item (or is inappropriate); null = no photo checked. */
    photo_matches_report?: boolean | null;
    photo_issue?: string | null;
    confidence?: number;
  };
  photo_urls: string[];
  /** The files behind photo_urls, in the same order (staff only). */
  photos?: string[];
  /** 'hidden': the photos may show personal data; other people do not see them until a moderator decides. */
  photo_check?: 'hidden' | 'ok' | null;
  created_at: string;
  owner: { id: string; display_name: string | null };
  open_flags?: number;
}

export interface Stats {
  /** returned counts reports; returned_items counts things: two reports can be about one. */
  totals: { reports: number; lost: number; found: number; pending: number; matched: number; returned: number; returned_lost: number; returned_items: number };
  users: number;
  blocked: number;
  matches: number;
  open_flags: number;
  /** Reported accounts waiting for review (0 before migration 0009). */
  open_user_reports?: number;
  /** Possible duplicate reports waiting for a decision (0 before migration 0012). */
  open_duplicates?: number;
  pending_claims: number;
  /** Reports whose photos may show personal data (0 before migration 0021). */
  photos_to_check?: number;
  by_city: { city: string; count: number; lost: number; found: number }[];
  /** Reports per area of Tripoli (nearest area to the map point); missing on an older server. */
  by_area?: { area: string; name_ar: string; name_en: string; count: number; lost: number; found: number }[];
  by_category: { category: string; count: number; lost: number }[];
  by_day: { day: string; lost: number; found: number }[];
}

/** The AI's texts in the dashboard's language: the Arabic ones when chosen and written, else the English. */
export function aiTexts(ai: Report['ai_attributes'], lang: string) {
  const ar = lang === 'ar';
  return {
    item: (ar && ai?.item_type_ar) || ai?.item_type || null,
    marks: (ar && ai?.distinguishing_marks_ar?.length ? ai.distinguishing_marks_ar : ai?.distinguishing_marks) ?? [],
    photoIssue: (ar && ai?.photo_issue_ar) || ai?.photo_issue || null,
    summary: (ar ? ai?.summary_ar : ai?.summary_en) || ai?.summary_en || ai?.summary_ar || null,
  };
}
