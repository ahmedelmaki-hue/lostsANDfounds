import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { conflict } from '../lib/errors.js';
import { db, must } from '../lib/supabase.js';
import { tellPossibleDuplicatesAfterHandover } from './duplicates.js';
import { endAcceptedRequests, endPendingRequests } from './reportClose.js';
import { getReportRows } from './reports.js';

/**
 * Verified handover (migration 0008). After a request is accepted, the person
 * receiving the item shows a one-time code (QR + 6 digits) and the person handing
 * it over scans or types it. Only a correct code marks the request "returned" and
 * closes the reports, so neither side can close it alone.
 */

export const CODE_TTL_MS = 10 * 60 * 1000;
export const MAX_ATTEMPTS = 5;

/** Prefix of the QR payload: "LF1:<claim id>:<6 digits>". */
export const QR_PREFIX = 'LF1';

export type HandoverRole = 'receiver' | 'giver';

/** Who receives and who hands over. "This is mine" on a FOUND report: the requester
 *  is the owner (receiver). "I found it" on a LOST report: the requester is the finder. */
export function handoverRoles(
  claim: { requester_id: string },
  target: { user_id: string; type: 'lost' | 'found' },
): { receiver: string; giver: string } {
  return target.type === 'found'
    ? { receiver: claim.requester_id, giver: target.user_id }
    : { receiver: target.user_id, giver: claim.requester_id };
}

export function roleOf(userId: string, roles: { receiver: string; giver: string }): HandoverRole | null {
  if (userId === roles.receiver) return 'receiver';
  if (userId === roles.giver) return 'giver';
  return null;
}

export function generateCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

/** Codes are stored hashed with the request id, so a leaked row is useless elsewhere. */
export function hashCode(claimId: string, code: string): string {
  return createHash('sha256').update(`${claimId}:${code}`).digest('hex');
}

export function codeMatches(claimId: string, code: string, storedHash: string): boolean {
  const a = Buffer.from(hashCode(claimId, code), 'hex');
  const b = Buffer.from(storedHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Accepts the 6 digits alone or the scanned QR payload; keeps only the digits. */
export function normalizeCode(input: string): string | null {
  const parts = input.trim().split(':');
  const raw = parts.length === 3 && parts[0] === QR_PREFIX ? parts[2] : input;
  const digits = raw.replace(/[\s-]/g, '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  return /^\d{6}$/.test(digits) ? digits : null;
}

/** The request behind a chat (a chat opens when a request is accepted; later requests win). */
export async function claimForConversation(conv: { report_id: string; initiator_id: string }) {
  const { data } = await db()
    .from('claims')
    .select('id, status, requester_id, report_id')
    .eq('report_id', conv.report_id)
    .eq('requester_id', conv.initiator_id)
    .in('status', ['approved', 'returned', 'cancelled'])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  // "cancelled": the request ended because one side closed their report; the chat is read-only.
  return data as { id: string; status: 'approved' | 'returned' | 'cancelled'; requester_id: string; report_id: string } | null;
}

/**
 * Records the handover: the request becomes "returned", BOTH reports are closed (the
 * requester's own report is found through the linked report or the AI match), and every other
 * request on them ends, accepted ones too: an item is handed over once. The people behind those
 * requests are told, and their own reports go on looking for a match.
 */
export async function completeHandover(
  claim: { id: string; requester_id: string; requester_report_id: string | null; match_id: string | null },
  target: { id: string; status: string },
): Promise<void> {
  // The report first, and only if it is not returned yet: of two codes confirmed at the same
  // moment, one wins.
  const won = must(await db().from('reports').update({ status: 'returned' }).eq('id', target.id).neq('status', 'returned').select('id')) as { id: string }[];
  if (!won.length) throw conflict('The item was already handed over');

  const now = new Date().toISOString();
  const update = await db().from('claims').update({ status: 'returned', returned_at: now }).eq('id', claim.id);
  if (update.error) {
    // Put the report back, so that the same code can be confirmed again.
    await db().from('reports').update({ status: target.status }).eq('id', target.id);
    throw new Error(update.error.message);
  }

  let ownReportId = claim.requester_report_id;
  let matchId = claim.match_id;
  if (!ownReportId && claim.match_id) {
    const { data: m } = await db().from('matches').select('lost_report_id, found_report_id').eq('id', claim.match_id).maybeSingle();
    const other = m ? (m.lost_report_id === target.id ? m.found_report_id : m.lost_report_id) : null;
    if (other) {
      const { data: r } = await db().from('reports').select('user_id').eq('id', other).maybeSingle();
      if (r?.user_id === claim.requester_id) ownReportId = other;
    }
  }
  // A request sent from the report page (not from a match card) carries no link:
  // find the requester's own report through an AI match with this report.
  if (!ownReportId) {
    const linked = await findLinkedReport(target.id, claim.requester_id);
    if (linked) ({ reportId: ownReportId, matchId } = linked);
  }

  if (ownReportId) await db().from('reports').update({ status: 'returned' }).eq('id', ownReportId);
  // The match between the two reports turned out right.
  if (matchId) await db().from('matches').update({ status: 'confirmed' }).eq('id', matchId);
  await db().from('handover_codes').delete().eq('claim_id', claim.id);

  // The handover is recorded; a problem while telling the others must not turn it into an error.
  const ids = [target.id, ownReportId].filter(Boolean) as string[];
  try {
    for (const row of await getReportRows(ids)) {
      await endAcceptedRequests(row, 'returned');
      await endPendingRequests(row, 'returned');
    }
  } catch (e) {
    console.error('[handover] ending the other requests:', e);
  }
  // A report flagged as a possible duplicate of these may be about the same item: tell its owner.
  await tellPossibleDuplicatesAfterHandover(ids).catch((e) => console.error('[duplicates] after handover:', e));
}

type MatchLink = { id: string; lost_report_id: string; found_report_id: string; score: number | string };

/**
 * Of the AI matches of report [targetId], the best-scored one whose other report belongs to
 * [requesterId] and is still open. Pure, so it can be tested without a database.
 */
export function pickLinkedReport(
  targetId: string,
  requesterId: string,
  matches: MatchLink[],
  reports: { id: string; user_id: string; status: string }[],
): { reportId: string; matchId: string } | null {
  const byId = new Map(reports.map((r) => [r.id, r]));
  const open = new Set(['approved', 'matched']);
  const ranked = [...matches].sort((a, b) => Number(b.score) - Number(a.score));
  for (const m of ranked) {
    const other = m.lost_report_id === targetId ? m.found_report_id : m.lost_report_id;
    const r = byId.get(other);
    if (r && r.user_id === requesterId && open.has(r.status)) return { reportId: r.id, matchId: m.id };
  }
  return null;
}

/** The requester's own report linked to [targetId] by an AI match (see [pickLinkedReport]). */
export async function findLinkedReport(targetId: string, requesterId: string): Promise<{ reportId: string; matchId: string } | null> {
  const { data: matches } = await db()
    .from('matches')
    .select('id, lost_report_id, found_report_id, score')
    .or(`lost_report_id.eq.${targetId},found_report_id.eq.${targetId}`)
    .neq('status', 'dismissed');
  if (!matches?.length) return null;
  const otherIds = matches.map((m) => (m.lost_report_id === targetId ? m.found_report_id : m.lost_report_id));
  const { data: reports } = await db().from('reports').select('id, user_id, status').in('id', otherIds).eq('user_id', requesterId);
  return pickLinkedReport(targetId, requesterId, matches as MatchLink[], reports ?? []);
}
