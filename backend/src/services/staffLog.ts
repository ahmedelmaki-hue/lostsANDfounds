import type { Request } from 'express';
import { db } from '../lib/supabase.js';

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
  return { items: data ?? [], total: count ?? 0, ready: true };
}
