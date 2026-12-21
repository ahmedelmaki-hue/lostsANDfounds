import { db } from '../lib/supabase.js';

/**
 * A person may report a post (flags) or an account (user_reports) once at a time:
 * the database keeps one row per reporter and post, or reporter and account.
 * While that row is open the administrators are still looking at it. Once they
 * have handled it (dismissed, or resolved), the same person may report again:
 * the row opens again with the new reason, dated now, so it is back at the top
 * of the dashboard. Returns false when the row is still open.
 */
export async function reopenHandledReport(
  table: 'flags' | 'user_reports',
  who: Record<string, string>,
  fresh: Record<string, unknown>,
): Promise<boolean> {
  let query = db()
    .from(table)
    .update({ ...fresh, status: 'open', created_at: new Date().toISOString() });
  for (const [column, value] of Object.entries(who)) query = query.eq(column, value);
  // Only a handled row: two reports sent at once cannot both reopen it.
  const { data, error } = await query.neq('status', 'open').select('id');
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}
