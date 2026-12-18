import { db, must } from '../lib/supabase.js';
import type { Lang } from './notificationText.js';

/**
 * How often one person may ask the owner of one report for contact.
 *
 * A request carries a proof of ownership, so repeating it is not only a nuisance: it is a way to
 * guess the finder's private detail. After a "no" there is one more try, a day later, for the real
 * owner whose first description was too short; after the second "no" it is over.
 */
export const MAX_TRIES = 2;
export const WAIT_MS = 24 * 3_600_000;
/** New requests per person per day, on all reports together. */
export const DAILY_LIMIT = 3;
/** Chat messages per person per minute: each one is a notification on the other phone. */
export const MESSAGES_PER_MINUTE = 20;

export type ContactState =
  | { state: 'open' } // no request yet
  | { state: 'pending' } // waiting for the answer
  | { state: 'accepted' } // there is a chat
  | { state: 'wait'; until: string } // one more try, from then on
  | { state: 'last' } // one more try, now
  | { state: 'refused' }; // no more tries

interface ClaimRow {
  report_id: string;
  status: string;
  decided_by: string | null;
  decision_note: string | null;
  created_at: string;
  updated_at: string | null;
}

/**
 * Did this request end through the two people? The owner's "no" and the requester's own
 * cancelling count as a try; a request that ended because the report was closed does not.
 */
const isTry = (c: ClaimRow) => (c.status === 'rejected' && c.decided_by !== null) || (c.status === 'cancelled' && !c.decision_note);

export function contactState(claims: ClaimRow[], now = Date.now()): ContactState {
  if (claims.some((c) => c.status === 'approved' || c.status === 'returned')) return { state: 'accepted' };
  if (claims.some((c) => c.status === 'pending')) return { state: 'pending' };
  const tries = claims.filter(isTry);
  if (!tries.length) return { state: 'open' };
  if (tries.length >= MAX_TRIES) return { state: 'refused' };
  const until = Math.max(...tries.map((c) => Date.parse(c.updated_at ?? c.created_at))) + WAIT_MS;
  return until > now ? { state: 'wait', until: new Date(until).toISOString() } : { state: 'last' };
}

/** The state of this person's requests for each of the reports. */
export async function contactStates(reportIds: string[], userId: string): Promise<Map<string, ContactState>> {
  const out = new Map<string, ContactState>();
  if (!reportIds.length) return out;
  const rows = must(
    await db().from('claims').select('report_id, status, decided_by, decision_note, created_at, updated_at').eq('requester_id', userId).in('report_id', reportIds),
  ) as ClaimRow[];
  for (const id of reportIds) out.set(id, contactState(rows.filter((r) => r.report_id === id)));
  return out;
}

/**
 * Why a request cannot be sent now, in the person's language (the app shows it as it is, so
 * versions that are already installed show it in Arabic too). Null when it can.
 */
export function refusalText(s: ContactState, lang: Lang, now = Date.now()): string | null {
  const ar = lang === 'ar';
  switch (s.state) {
    case 'pending':
      return ar ? 'أرسلت طلباً على هذا البلاغ، وهو في انتظار الرد.' : 'You already sent a request on this report. It is waiting for an answer.';
    case 'accepted':
      return ar ? 'طلبك على هذا البلاغ مقبول. تجد المحادثة في الرسائل.' : 'Your request on this report was accepted. The chat is in your messages.';
    case 'wait': {
      const hours = Math.max(1, Math.ceil((Date.parse(s.until) - now) / 3_600_000));
      return ar
        ? `يمكنك إرسال طلب أخير بعد ${hours === 1 ? 'ساعة' : hours === 2 ? 'ساعتين' : hours <= 10 ? `${hours} ساعات` : `${hours} ساعة`}. اكتب فيه تفاصيل أكثر.`
        : `You can send one last request in ${hours} hour${hours === 1 ? '' : 's'}. Give more details in it.`;
    }
    case 'refused':
      return ar ? 'لم يُقبل طلبك مرتين على هذا البلاغ، فلا يمكن إرسال طلب آخر عليه.' : 'Two requests on this report were not accepted, so you cannot send another one.';
    default:
      return null;
  }
}

export const dailyLimitText = (lang: Lang) =>
  lang === 'ar' ? `وصلت إلى حد ${DAILY_LIMIT} طلبات في اليوم. حاول غداً.` : `You reached the limit of ${DAILY_LIMIT} requests a day. Try again tomorrow.`;

export const tooManyMessagesText = (lang: Lang) => (lang === 'ar' ? 'رسائل كثيرة في وقت قصير. انتظر دقيقة ثم أكمل.' : 'Too many messages in a short time. Wait a minute and go on.');
