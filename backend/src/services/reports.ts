import { db, must, signPhotoList } from '../lib/supabase.js';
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
  /** 'hidden': the photos may show personal data and wait for a moderator (migration 0021). */
  photo_check?: 'hidden' | 'ok' | null;
}

export const PUBLIC_STATUSES = ['approved', 'matched', 'returned'];
/** Still looking for its owner / item: listed on the home screen and offered as a match.
 *  A returned report stays readable by link (e.g. from the chat) but is no longer listed. */
export const OPEN_STATUSES = ['approved', 'matched'];

export async function getReportRow(id: string): Promise<ReportRow | null> {
  const { data, error } = await db().from('reports_public').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return data as ReportRow | null;
}

export async function getReportRows(ids: string[]): Promise<ReportRow[]> {
  const rows: ReportRow[] = [];
  // In parts: the ids travel in the URL, which has a maximum length.
  for (let i = 0; i < ids.length; i += 100) rows.push(...(must(await db().from('reports_public').select('*').in('id', ids.slice(i, i + 100))) as ReportRow[]));
  return rows;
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

/**
 * FOUND reports whose full details this viewer may see because a contact request
 * between them was accepted: either the viewer's request on the found report was
 * accepted, or the finder's request (linked to this found report) on the viewer's
 * lost report was accepted by the viewer.
 */
async function unlockedFoundReports(foundIds: string[], viewerId: string): Promise<Set<string>> {
  const out = new Set<string>();
  if (!foundIds.length) return out;
  const accepted = ['approved', 'returned'];
  const { data: asRequester } = await db()
    .from('claims')
    .select('report_id')
    .eq('requester_id', viewerId)
    .in('report_id', foundIds)
    .in('status', accepted);
  asRequester?.forEach((c) => out.add(c.report_id));
  const { data: linked } = await db()
    .from('claims')
    .select('report_id, requester_report_id')
    .in('requester_report_id', foundIds)
    .in('status', accepted);
  if (linked?.length) {
    const { data: targets } = await db().from('reports').select('id, user_id').in('id', [...new Set(linked.map((c) => c.report_id))]);
    const mine = new Set((targets ?? []).filter((t) => t.user_id === viewerId).map((t) => t.id));
    linked.forEach((c) => mine.has(c.report_id) && out.add(c.requester_report_id));
  }
  return out;
}

/** API representation of a report. Phone numbers and secrets are never included.
 *
 *  Privacy rules (the owner and administrators always see everything):
 *  - Exact location (coordinates, street address) is hidden from everyone else; they see the city.
 *  - FOUND reports also hide their photos, description and AI summary/model from everyone else,
 *    until a contact request between the two people is accepted. Only the category, colour,
 *    brand, city, date and title stay public, so a claimant has to describe the item from
 *    their own knowledge rather than from what the app showed them (`details_hidden: true`).
 *  The matching engine and the AI read the full report inside the server, so none of this
 *  affects matching accuracy. */
export async function serializeReports(rows: ReportRow[], viewerId?: string, opts: { admin?: boolean } = {}) {
  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const names = new Map<string, string | null>();
  if (userIds.length) {
    const { data } = await db().from('profiles').select('id, display_name').in('id', userIds);
    data?.forEach((p) => names.set(p.id, p.display_name));
  }
  const isPrivileged = (r: ReportRow) => Boolean(opts.admin) || viewerId === r.user_id;
  const unlocked = viewerId
    ? await unlockedFoundReports(rows.filter((r) => r.type === 'found' && !isPrivileged(r)).map((r) => r.id), viewerId)
    : new Set<string>();
  return Promise.all(
    rows.map(async (r) => {
      const showLocation = isPrivileged(r);
      // A photo that may show an ID card or a bank card waits for a moderator; its owner still sees it.
      const photos = r.photo_check === 'hidden' && !isPrivileged(r) ? [] : r.photos;
      const hideDetails = r.type === 'found' && !isPrivileged(r) && !unlocked.has(r.id);
      if (hideDetails) {
        return {
          id: r.id,
          type: r.type,
          title: r.title,
          description: '',
          category: r.category,
          color: r.color,
          brand: r.brand,
          event_date: r.event_date,
          city: r.city,
          address_text: null,
          lat: null,
          lng: null,
          status: r.status,
          ai_status: r.ai_status,
          ai_attributes: null,
          photo_urls: [] as string[],
          created_at: r.created_at,
          owner: { id: r.user_id, display_name: names.get(r.user_id) ?? 'User' },
          is_mine: false,
          details_hidden: true,
        };
      }
      return {
        id: r.id,
        type: r.type,
        title: r.title,
        description: r.description,
        category: r.category,
        color: r.color,
        brand: r.brand,
        event_date: r.event_date,
        city: r.city,
        address_text: showLocation ? r.address_text : null,
        lat: showLocation ? r.lat : null,
        lng: showLocation ? r.lng : null,
        status: r.status,
        ai_status: r.ai_status,
        ai_attributes: r.ai_attributes
          ? {
              item_type: r.ai_attributes.item_type,
              // Arabic for display; missing on reports read before the AI wrote it.
              item_type_ar: r.ai_attributes.item_type_ar ?? null,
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
                    distinguishing_marks_ar: r.ai_attributes.distinguishing_marks_ar ?? null,
                    contains_sensitive_document: r.ai_attributes.contains_sensitive_document,
                    photo_matches_report: r.ai_attributes.photo_matches_report ?? null,
                    photo_issue: r.ai_attributes.photo_issue ?? null,
                    photo_issue_ar: r.ai_attributes.photo_issue_ar ?? null,
                    confidence: r.ai_attributes.confidence,
                  }
                : {}),
            }
          : null,
        ...(await photoFields(photos, Boolean(opts.admin))),
        // Whether the photos wait for a moderator.
        ...(opts.admin ? { photo_check: r.photo_check ?? null } : {}),
        created_at: r.created_at,
        owner: { id: r.user_id, display_name: names.get(r.user_id) ?? 'User' },
        is_mine: viewerId === r.user_id,
        details_hidden: false,
      };
    }),
  );
}

/** The photos' addresses; for the dashboard also each file's name, in the same order (to remove one). */
async function photoFields(paths: string[], admin: boolean) {
  const urls = await signPhotoList(paths);
  const kept = paths.map((p, i) => [p, urls[i]] as const).filter(([, u]) => u);
  return { photo_urls: kept.map(([, u]) => u!), ...(admin ? { photos: kept.map(([p]) => p) } : {}) };
}

export async function serializeReport(row: ReportRow, viewerId?: string, opts: { admin?: boolean } = {}) {
  return (await serializeReports([row], viewerId, opts))[0];
}
