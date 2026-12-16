import { db, must } from '../lib/supabase.js';
import { conflict } from '../lib/errors.js';
import { notify } from './notify.js';
import { notificationText } from './notificationText.js';
import { getReportRow, type ReportRow } from './reports.js';

/**
 * Closing a report (by its owner, or by an administrator for a confirmed duplicate):
 * hidden from others, matching stops, requests on it end and the people involved are told.
 */

/** What happened to the report, for the people with a request on it. */
export type ReportEnd = 'closed' | 'deleted' | 'duplicate' | 'removed';

// The app translates these notes; a removed report uses one that installed apps already know.
const END_NOTE: Record<ReportEnd, string> = {
  closed: 'Report closed by its owner',
  deleted: 'Report deleted by its owner',
  duplicate: 'Report closed as a duplicate',
  removed: 'Report closed',
};

/** Ends the pending requests that involve this report, telling the people waiting. */
export async function endPendingRequests(row: ReportRow, how: ReportEnd) {
  // Requests other people sent on this report: rejected, and they are told why.
  const { data: incoming } = await db()
    .from('claims')
    .update({ status: 'rejected', decision_note: END_NOTE[how] })
    .eq('report_id', row.id)
    .eq('status', 'pending')
    .select('id, requester_id');
  await Promise.all(
    (incoming ?? []).map((c: { id: string; requester_id: string }) =>
      notify(c.requester_id, {
        type: 'claim_decision',
        text: notificationText.requestEnded({ title: row.title, how }),
        data: { claim_id: c.id },
      }),
    ),
  );
  // Requests the owner sent with this report attached: no longer needed.
  await db().from('claims').update({ status: 'cancelled' }).eq('requester_report_id', row.id).eq('status', 'pending');
}

type AcceptedClaim = { id: string; report_id: string; requester_id: string; requester_report_id: string | null };

/** Accepted requests (chat open, no handover yet) that involve this report on either side. */
export async function acceptedRequests(reportId: string): Promise<AcceptedClaim[]> {
  const { data } = await db()
    .from('claims')
    .select('id, report_id, requester_id, requester_report_id')
    .eq('status', 'approved')
    .or(`report_id.eq.${reportId},requester_report_id.eq.${reportId}`);
  return (data ?? []) as AcceptedClaim[];
}

/**
 * Closing a report ends its accepted requests too: the request is cancelled, the chat
 * becomes read-only, the other person is told why, and their report (if any) is
 * published again so it can match other reports.
 */
async function endAcceptedRequests(row: ReportRow, reason: string | null) {
  for (const c of await acceptedRequests(row.id)) {
    must(await db().from('claims').update({ status: 'cancelled', decision_note: 'Report closed' }).eq('id', c.id).eq('status', 'approved').select('id'));
    const onTarget = c.report_id === row.id;
    const target = onTarget ? row : await getReportRow(c.report_id);
    const otherUser = onTarget ? c.requester_id : target?.user_id;
    const otherReport = onTarget ? c.requester_report_id : c.report_id;
    if (otherReport && !(await acceptedRequests(otherReport)).length) {
      await db().from('reports').update({ status: 'approved' }).eq('id', otherReport).eq('status', 'matched');
    }
    if (!otherUser) continue;
    const { data: conv } = await db().from('conversations').select('id').eq('report_id', c.report_id).eq('initiator_id', c.requester_id).maybeSingle();
    await notify(otherUser, {
      type: 'claim_decision',
      text: notificationText.acceptedRequestEnded({ title: target?.title ?? row.title, reason }),
      data: { claim_id: c.id, report_id: c.report_id, ...(conv ? { conversation_id: conv.id } : {}) },
    });
  }
}

export async function closeReport(row: ReportRow, reason: string | null) {
  if (row.status === 'closed') return;
  if (row.status === 'returned') throw conflict('This item was already returned.');
  await endAcceptedRequests(row, reason);
  // Its accepted requests are over, so a reopened report is simply published again.
  const closedFrom = row.status === 'matched' ? 'approved' : row.status;
  const withReason = await db().from('reports').update({ status: 'closed', close_reason: reason, closed_from: closedFrom }).eq('id', row.id);
  if (withReason.error) {
    // Before migration 0010 there are no close_reason / closed_from columns.
    must(await db().from('reports').update({ status: 'closed' }).eq('id', row.id).select('id'));
  }
  await endPendingRequests(row, reason === 'duplicate' ? 'duplicate' : 'closed');
}

/**
 * An administrator takes a report down: hidden from others and kept on record, and it can be
 * accepted again later. Requests on it end and the people waiting or chatting are told.
 * The caller tells the owner why.
 */
export async function rejectReport(row: ReportRow, reason: string) {
  const returned = () => conflict('This item was returned to its owner. The report stays on record and cannot be changed.');
  if (row.status === 'returned') throw returned();
  // Checked again in the update: the handover may have been confirmed a moment ago.
  const changed = must(await db().from('reports').update({ status: 'rejected', rejection_reason: reason }).eq('id', row.id).neq('status', 'returned').select('id')) as { id: string }[];
  if (!changed.length) throw returned();
  await endAcceptedRequests(row, 'removed');
  await endPendingRequests(row, 'removed');
}

/**
 * Why a report may not be deleted: it records a returned item, or a chat that the other person
 * or a fraud report may rely on (deleting a report deletes its chats). Null when it may.
 */
export async function deleteBlock(row: ReportRow): Promise<'returned' | 'chat' | null> {
  if (row.status === 'returned') return 'returned';
  const { count: accepted } = await db()
    .from('claims')
    .select('id', { count: 'exact', head: true })
    .or(`report_id.eq.${row.id},requester_report_id.eq.${row.id}`)
    .in('status', ['approved', 'returned']);
  if (accepted) return 'chat';
  // A request that was accepted and later ended still has its chat on record.
  const { count: chats } = await db().from('conversations').select('id', { count: 'exact', head: true }).eq('report_id', row.id);
  return chats ? 'chat' : null;
}

