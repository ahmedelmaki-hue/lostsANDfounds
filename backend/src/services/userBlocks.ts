import { db, must } from '../lib/supabase.js';
import { HttpError } from '../lib/errors.js';
import { notify } from './notify.js';
import { notificationText } from './notificationText.js';
import { acceptedRequests } from './reportClose.js';
import { getReportRows } from './reports.js';

/**
 * A person blocks the other side of a chat (migration 0022). The chat closes for both and stays
 * readable, the requests between them end, and no new request or message can pass between them.
 * The blocked person is only told that the chat was closed, never that they were blocked.
 */

/** Before migration 0022 the table is missing: then nobody has blocked anybody. */
const MISSING = new Set(['PGRST205', '42P01']);
export const NOT_READY = 'Blocking is not available yet. Try again later.';

/** Who blocked whom between two people. */
export async function blocksBetween(a: string, b: string): Promise<{ aBlockedB: boolean; bBlockedA: boolean }> {
  const { data, error } = await db().from('user_blocks').select('blocker_id, blocked_id').in('blocker_id', [a, b]).in('blocked_id', [a, b]);
  if (error) {
    if (MISSING.has(error.code)) return { aBlockedB: false, bBlockedA: false };
    throw new Error(error.message);
  }
  const rows = (data ?? []) as { blocker_id: string; blocked_id: string }[];
  return { aBlockedB: rows.some((r) => r.blocker_id === a && r.blocked_id === b), bBlockedA: rows.some((r) => r.blocker_id === b && r.blocked_id === a) };
}

/** Note on the requests that a block ended; the app translates it. */
export const CHAT_CLOSED = 'Chat closed';

type Conv = { id: string; report_id: string; report_owner_id: string; initiator_id: string };
type Claim = { id: string; report_id: string; requester_id: string; requester_report_id: string | null; status: string };

/** Blocks the other person of the chat and ends what is open between the two. Safe to repeat. */
export async function blockFromChat(uid: string, conv: Conv): Promise<{ blockedId: string }> {
  const other = conv.report_owner_id === uid ? conv.initiator_id : conv.report_owner_id;
  const { error } = await db().from('user_blocks').insert({ blocker_id: uid, blocked_id: other, conversation_id: conv.id });
  if (error && error.code !== '23505') {
    if (MISSING.has(error.code)) throw new HttpError(503, NOT_READY);
    throw new Error(error.message);
  }
  await endRequestsBetween(uid, other);
  return { blockedId: other };
}

/** Ends the pending and accepted requests between two people, whichever of them sent them. */
async function endRequestsBetween(uid: string, other: string) {
  const claims = must(
    await db().from('claims').select('id, report_id, requester_id, requester_report_id, status').in('requester_id', [uid, other]).in('status', ['pending', 'approved']),
  ) as Claim[];
  const reports = new Map((await getReportRows([...new Set(claims.map((c) => c.report_id))])).map((r) => [r.id, r]));
  // Only the requests one of them sent on a report of the other.
  const between = claims.filter((c) => {
    const owner = reports.get(c.report_id)?.user_id;
    return (c.requester_id === uid && owner === other) || (c.requester_id === other && owner === uid);
  });

  for (const c of between) {
    // A request that is no longer what it was (accepted or handed over a moment ago) is left alone.
    const status = c.status === 'pending' && c.requester_id === other ? 'rejected' : 'cancelled';
    const ended = must(await db().from('claims').update({ status, decision_note: CHAT_CLOSED }).eq('id', c.id).eq('status', c.status).select('id')) as unknown[];
    if (!ended.length || c.status !== 'approved') continue;

    // The chat was open: both reports go back to "published" unless another chat is still open on them.
    for (const reportId of [c.report_id, c.requester_report_id]) {
      if (reportId && !(await acceptedRequests(reportId)).length) {
        await db().from('reports').update({ status: 'approved' }).eq('id', reportId).eq('status', 'matched');
      }
    }
    const { data: conv } = await db().from('conversations').select('id').eq('report_id', c.report_id).eq('initiator_id', c.requester_id).maybeSingle();
    await notify(other, {
      type: 'claim_decision',
      text: notificationText.chatClosed({ title: reports.get(c.report_id)?.title ?? '' }),
      data: { claim_id: c.id, report_id: c.report_id, ...(conv ? { conversation_id: conv.id } : {}) },
    });
  }
}

/** The people this person blocked, newest first. */
export async function blockedBy(uid: string) {
  const { data, error } = await db().from('user_blocks').select('blocked_id, created_at').eq('blocker_id', uid).order('created_at', { ascending: false });
  if (error) {
    if (MISSING.has(error.code)) return [];
    throw new Error(error.message);
  }
  const rows = (data ?? []) as { blocked_id: string; created_at: string }[];
  const { data: profiles } = rows.length ? await db().from('profiles').select('id, display_name').in('id', rows.map((r) => r.blocked_id)) : { data: [] };
  const names = new Map(((profiles ?? []) as { id: string; display_name: string | null }[]).map((p) => [p.id, p.display_name]));
  return rows.map((r) => ({ user_id: r.blocked_id, display_name: names.get(r.blocked_id) ?? null, blocked_at: r.created_at }));
}

/** Lifts a block. The old chat stays closed: a new request starts a new conversation. */
export async function unblock(uid: string, blockedId: string): Promise<boolean> {
  const { data, error } = await db().from('user_blocks').delete().eq('blocker_id', uid).eq('blocked_id', blockedId).select('blocked_id');
  if (error) {
    if (MISSING.has(error.code)) return false;
    throw new Error(error.message);
  }
  return (data ?? []).length > 0;
}

/** How many people blocked each of these accounts (for the dashboard). */
export async function blockCounts(ids: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!ids.length) return counts;
  const { data, error } = await db().from('user_blocks').select('blocked_id').in('blocked_id', ids);
  if (error) return counts; // before migration 0022, or a hiccup: the list still shows
  for (const r of (data ?? []) as { blocked_id: string }[]) counts.set(r.blocked_id, (counts.get(r.blocked_id) ?? 0) + 1);
  return counts;
}
