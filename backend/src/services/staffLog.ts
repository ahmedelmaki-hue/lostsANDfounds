import type { Request } from 'express';
import { db, must } from '../lib/supabase.js';

/**
 * The record of what managers and moderators decide in the dashboard (migration 0024).
 * Rows are only ever added: the database lets the backend insert and read, not change or delete.
 */
export const ACTIONS = {
  reports: ['report_approved', 'report_rejected', 'report_deleted', 'report_rematched'],
  photos: ['photo_removed', 'photos_ok'],
  flags: ['flag_report_removed', 'flag_dismissed', 'user_report_dismissed'],
  duplicates: ['duplicate_closed', 'duplicate_dismissed'],
  accounts: ['account_blocked', 'account_unblocked'],
  staff: ['staff_added', 'staff_password_reset', 'staff_removed'],
} as const;
export type ActionGroup = keyof typeof ACTIONS;
export type StaffAction = (typeof ACTIONS)[ActionGroup][number];

/** "Table not found" from PostgREST and from Postgres: before migration 0024. */
const MISSING = new Set(['PGRST205', '42P01']);

/**
 * Records one decision, after it was carried out. A failure here never undoes or hides the
 * decision: it is written to the server's log instead.
 */
export async function recordAction(
  user: Request['user'],
  action: StaffAction,
  about: { reportId?: string; accountId?: string; subject?: string | null; details?: string | null } = {},
): Promise<void> {
  if (!user?.staff) return;
  try {
    const { error } = await db().from('staff_log').insert({
      staff_id: user.id,
      staff_name: user.displayName || user.staff.username || 'Staff',
      staff_level: user.staff.level,
      action,
      report_id: about.reportId ?? null,
      account_id: about.accountId ?? null,
      subject: about.subject ?? null,
      details: about.details ?? null,
    });
    if (error && !MISSING.has(error.code)) console.error('[staff log] not recorded:', action, error.message);
  } catch (e) {
    console.error('[staff log] not recorded:', action, e);
  }
}

/** Who approved this report last; null when nobody is on record (from before the log, or before migration 0024). */
export async function approvedBy(reportId: string): Promise<string | null> {
  const { data, error } = await db().from('staff_log').select('staff_name').eq('report_id', reportId).eq('action', 'report_approved').order('created_at', { ascending: false }).limit(1);
  // One box on the report page: a problem here must not keep the moderator from the report.
  if (error) {
    if (!MISSING.has(error.code)) console.error('[staff log] not read:', error.message);
    return null;
  }
  return (data as { staff_name: string }[] | null)?.[0]?.staff_name ?? null;
}

/** A page of the log, newest first. `ready` is false before migration 0024. */
export async function readLog(f: { group?: ActionGroup; staffId?: string; limit: number; offset: number }) {
  let query = db().from('staff_log').select('*', { count: 'exact' });
  if (f.group) query = query.in('action', [...ACTIONS[f.group]]);
  if (f.staffId) query = query.eq('staff_id', f.staffId);
  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .order('id') // the same order on every page
    .range(f.offset, f.offset + f.limit - 1);
  if (error) {
    if (MISSING.has(error.code)) return { items: [], total: 0, ready: false };
    throw new Error(error.message);
  }
  const rows = (data ?? []) as { report_id: string | null }[];
  // A report may be gone since: then there is nothing to open. At most one page of ids (300),
  // in parts because they travel in the address.
  const ids = [...new Set(rows.map((r) => r.report_id).filter((id): id is string => !!id))];
  const there = new Set<string>();
  for (let i = 0; i < ids.length; i += 100) {
    const found = must(await db().from('reports').select('id').in('id', ids.slice(i, i + 100))) as { id: string }[];
    found.forEach((r) => there.add(r.id));
  }
  return { items: rows.map((r) => ({ ...r, report_exists: !!r.report_id && there.has(r.report_id) })), total: count ?? 0, ready: true };
}
