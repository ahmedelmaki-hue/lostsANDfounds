import { db, must, signPhotos } from '../lib/supabase.js';
import type { MatchableReport } from '../matching/types.js';

/** Row shape of the reports_public view. */
export interface ReportRow {
  id: string;
  user_id: string;
  type: 'lost' | 'found';
  title: string;
  description: string;
  category: string;
  color: string | null;
  brand: string | null;
  event_date: string;
  city: string | null;
  address_text: string | null;
  photos: string[];
  status: string;
  ai_status: string;
  ai_attributes: MatchableReport['ai_attributes'];
  created_at: string;
  lat: number | null;
  lng: number | null;
}

export const PUBLIC_STATUSES = ['approved', 'matched', 'returned'];

export async function getReportRow(id: string): Promise<ReportRow | null> {
  const { data, error } = await db().from('reports_public').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return data as ReportRow | null;
}

export async function getReportRows(ids: string[]): Promise<ReportRow[]> {
  if (!ids.length) return [];
  return must(await db().from('reports_public').select('*').in('id', ids)) as ReportRow[];
}

export function toMatchable(r: ReportRow): MatchableReport {
  return {
    id: r.id,
    type: r.type,
    title: r.title,
    description: r.description,
    category: r.category,
    color: r.color,
    brand: r.brand,
    event_date: r.event_date,
    lat: r.lat,
    lng: r.lng,
    city: r.city,
    address_text: r.address_text,
    ai_attributes: r.ai_attributes,
  };
}

/** API representation of a report. Phone numbers and secrets are never included. */
export async function serializeReports(rows: ReportRow[], viewerId?: string, opts: { admin?: boolean } = {}) {
  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const names = new Map<string, string | null>();
  if (userIds.length) {
    const { data } = await db().from('profiles').select('id, display_name').in('id', userIds);
    data?.forEach((p) => names.set(p.id, p.display_name));
  }
  return Promise.all(
    rows.map(async (r) => ({
      id: r.id,
      type: r.type,
      title: r.title,
      description: r.description,
      category: r.category,
      color: r.color,
      brand: r.brand,
      event_date: r.event_date,
      city: r.city,
      address_text: r.address_text,
      lat: r.lat,
      lng: r.lng,
      status: r.status,
      ai_status: r.ai_status,
      ai_attributes: r.ai_attributes
        ? {
            item_type: r.ai_attributes.item_type,
            colors: r.ai_attributes.colors,
            brand: r.ai_attributes.brand,
            model: r.ai_attributes.model,
            summary_en: r.ai_attributes.summary_en,
            summary_ar: r.ai_attributes.summary_ar,
            ...(opts.admin
              ? {
                  keywords_en: r.ai_attributes.keywords_en,
                  keywords_ar: r.ai_attributes.keywords_ar,
                  distinguishing_marks: r.ai_attributes.distinguishing_marks,
                  contains_sensitive_document: r.ai_attributes.contains_sensitive_document,
                  confidence: r.ai_attributes.confidence,
                }
              : {}),
          }
        : null,
      photo_urls: await signPhotos(r.photos),
      created_at: r.created_at,
      owner: { id: r.user_id, display_name: names.get(r.user_id) ?? 'User' },
      is_mine: viewerId === r.user_id,
    })),
  );
}

export async function serializeReport(row: ReportRow, viewerId?: string, opts: { admin?: boolean } = {}) {
  return (await serializeReports([row], viewerId, opts))[0];
}
