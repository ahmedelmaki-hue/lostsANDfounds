import { Router } from 'express';
import { z } from 'zod';
import { db, must } from '../lib/supabase.js';
import { badRequest, conflict, forbidden, HttpError, notFound } from '../lib/errors.js';
import { claimForConversation, handoverRoles, roleOf } from '../services/handover.js';
import { requireAuth, requireNotBlocked } from '../middleware/auth.js';
import { notify } from '../services/notify.js';
import { notificationText, parseLang } from '../services/notificationText.js';
import { MESSAGES_PER_MINUTE, tooManyMessagesText } from '../services/contactLimits.js';
import { reopenHandledReport } from '../services/reportAgain.js';
import { blockedBy, blockFromChat, blocksBetween, unblock } from '../services/userBlocks.js';
import { getReportRow, PUBLIC_STATUSES } from '../services/reports.js';
import { maskChatNumbers, maskLongNumbers } from '../lib/privacy.js';

/**
 * In-platform messaging between the owner and the finder.
 * Neither side ever sees the other's phone number — only a display name.
 * A conversation can only be opened by accepting a contact request
 * (see routes/claims.ts); there is no endpoint to open one directly.
 * Messages are private to the two parties. Administrators read a chat only when
 * one side reports the other and chooses to attach the chat (see report-user).
 */
export const conversationsRouter = Router();

const UserReport = z.object({
  reason: z.enum(['fraud', 'abuse', 'false_claim', 'other']),
  details: z.string().trim().max(500).nullish(),
  include_chat: z.boolean().default(false),
});
type Conv = { id: string; report_id: string; report_owner_id: string; initiator_id: string };

/** Files (or, after the administrators handled the earlier one, files again) a report about the
 *  other person of the chat. `quiet`: when it comes with a block, an open earlier report is fine. */
async function fileUserReport(uid: string, conv: Conv, body: z.infer<typeof UserReport>, quiet = false) {
  const reportedId = conv.report_owner_id === uid ? conv.initiator_id : conv.report_owner_id;
  if (body.reason === 'other' && !body.details) throw badRequest('Describe the problem.');
  const { error } = await db().from('user_reports').insert({
    reported_id: reportedId,
    reporter_id: uid,
    conversation_id: conv.id,
    reason: body.reason,
    details: body.details || null,
    include_chat: body.include_chat,
  });
  if (error?.code === '23505') {
    // Reported before: again only once the administrators have handled the earlier report.
    const reopened = await reopenHandledReport(
      'user_reports',
      { reported_id: reportedId, reporter_id: uid },
      { conversation_id: conv.id, reason: body.reason, details: body.details || null, include_chat: body.include_chat },
    );
    if (!reopened && !quiet) throw conflict('You already reported this user.');
  } else if (error) throw new Error(error.message);
}

/** Report the other person in a chat (migration 0009). Administrators review it
 *  and can block the account; the reported person is never told who reported them. */
conversationsRouter.post('/conversations/:id/report-user', requireAuth, async (req, res) => {
  const body = UserReport.parse(req.body);
  const uid = req.user!.id;
  await fileUserReport(uid, await loadConversationFor(String(req.params.id), uid), body);
  res.status(201).json({ ok: true });
});

/** Block the other person of the chat (migration 0022): the chat closes for both, the requests
 *  between them end, and nothing new can pass between them. Optionally reported at the same time. */
conversationsRouter.post('/conversations/:id/block', requireAuth, async (req, res) => {
  const body = z.object({ report: UserReport.nullish() }).parse(req.body ?? {});
  const uid = req.user!.id;
  const conv = await loadConversationFor(String(req.params.id), uid);
  if (body.report?.reason === 'other' && !body.report.details) throw badRequest('Describe the problem.');
  const { blockedId } = await blockFromChat(uid, conv);
  if (body.report) await fileUserReport(uid, conv, body.report, true);
  res.status(201).json({ ok: true, blocked_id: blockedId });
});

/** The people the caller blocked (profile -> blocked people). */
conversationsRouter.get('/blocks', requireAuth, async (req, res) => {
  res.json(await blockedBy(req.user!.id));
});

/** Lifts a block. The old chat stays closed; a new request can be sent again. */
conversationsRouter.delete('/blocks/:userId', requireAuth, async (req, res) => {
  await unblock(req.user!.id, String(req.params.userId));
  res.status(204).end();
});

/** Opens (or returns the existing) conversation with the owner of a report.
 *  Called only when the report owner accepts a contact request. */
export async function openConversation(reportId: string, initiatorId: string, matchId?: string | null) {
  const report = await getReportRow(reportId);
  if (!report || !PUBLIC_STATUSES.includes(report.status)) throw notFound('Report not found');
  if (report.user_id === initiatorId) throw badRequest('You cannot message yourself');

  const { data: existing } = await db()
    .from('conversations')
    .select('*')
    .eq('report_id', reportId)
    .eq('initiator_id', initiatorId)
    .maybeSingle();
  if (existing) return existing;

  return must(
    await db()
      .from('conversations')
      .insert({ report_id: reportId, initiator_id: initiatorId, report_owner_id: report.user_id, match_id: matchId ?? null })
      .select('*')
      .single(),
  );
}

// ---------------------------------------------------------------------------
// Read state (migration 0006). Each side has a "last read" time; a conversation
// is unread for a user when its last message is newer than that. Sending a
// message moves the sender's own read time forward. Until the migration has run
// the columns are missing and everything simply counts as read.
// ---------------------------------------------------------------------------
type ConvRow = { report_owner_id: string; initiator_id: string; last_message_at: string; owner_last_read_at?: string | null; initiator_last_read_at?: string | null };

const readColumn = (conv: Pick<ConvRow, 'report_owner_id'>, userId: string) =>
  conv.report_owner_id === userId ? 'owner_last_read_at' : 'initiator_last_read_at';

export function isUnreadFor(conv: ConvRow, userId: string): boolean {
  const readAt = conv.report_owner_id === userId ? conv.owner_last_read_at : conv.initiator_last_read_at;
  if (!readAt) return false;
  return Date.parse(conv.last_message_at) > Date.parse(readAt);
}

/** Number of conversations with messages this user has not read yet (for the app's badge). */
export async function countUnreadConversations(userId: string): Promise<number> {
  const { data, error } = await db()
    .from('conversations')
    .select('report_owner_id, initiator_id, last_message_at, owner_last_read_at, initiator_last_read_at')
    .or(`report_owner_id.eq.${userId},initiator_id.eq.${userId}`);
  if (error || !data) return 0;
  return (data as ConvRow[]).filter((c) => isUnreadFor(c, userId)).length;
}

conversationsRouter.get('/conversations', requireAuth, async (req, res) => {
  const uid = req.user!.id;
  const convs = must(
    await db()
      .from('conversations')
      .select('*, report:reports(id, title, type, status, category)')
      .or(`report_owner_id.eq.${uid},initiator_id.eq.${uid}`)
      .order('last_message_at', { ascending: false }),
  ) as any[];

  const otherIds = [...new Set(convs.map((c) => (c.report_owner_id === uid ? c.initiator_id : c.report_owner_id)))];
  const { data: profiles } = otherIds.length
    ? await db().from('profiles').select('id, display_name').in('id', otherIds)
    : { data: [] as { id: string; display_name: string | null }[] };
  const names = new Map((profiles ?? []).map((p) => [p.id, p.display_name]));

  const last = await Promise.all(
    convs.map((c) =>
      db().from('messages').select('body, sender_id, created_at').eq('conversation_id', c.id).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    ),
  );

  res.json(
    convs.map((c, i) => {
      const otherId = c.report_owner_id === uid ? c.initiator_id : c.report_owner_id;
      return {
        id: c.id,
        report: c.report,
        other_party: { id: otherId, display_name: names.get(otherId) ?? 'User' },
        last_message: last[i].data ?? null,
        last_message_at: c.last_message_at,
        unread: isUnreadFor(c, uid),
      };
    }),
  );
});

async function loadConversationFor(id: string, userId: string) {
  const { data: conv } = await db().from('conversations').select('*').eq('id', id).maybeSingle();
  if (!conv) throw notFound('Conversation not found');
  if (![conv.report_owner_id, conv.initiator_id].includes(userId)) throw forbidden();
  return conv;
}

/** Conversation header: who the chat is with (display name only, never the phone number)
 *  and what it is about (the app shows a safety notice for official documents). */
conversationsRouter.get('/conversations/:id', requireAuth, async (req, res) => {
  const uid = req.user!.id;
  const conv = await loadConversationFor(String(req.params.id), uid);
  const otherId = conv.report_owner_id === uid ? conv.initiator_id : conv.report_owner_id;
  const [{ data: report }, { data: other }, claim] = await Promise.all([
    db().from('reports').select('id, title, type, category, user_id').eq('id', conv.report_id).maybeSingle(),
    db().from('profiles').select('display_name').eq('id', otherId).maybeSingle(),
    claimForConversation(conv),
  ]);
  // The handover strip in the chat: who shows the code, who scans it, and whether it is done.
  const role = claim && report ? roleOf(uid, handoverRoles(claim, report)) : null;
  // "mine": the caller blocked the other person. "closed": the other person did; they are not told why.
  const blocks = await blocksBetween(uid, otherId);
  res.json({
    block: blocks.aBlockedB ? 'mine' : blocks.bBlockedA ? 'closed' : null,
    id: conv.id,
    report: report ? { id: report.id, title: report.title, type: report.type, category: report.category } : null,
    other_party: { id: otherId, display_name: other?.display_name ?? 'User' },
    handover: claim && role ? { claim_id: claim.id, role, status: claim.status } : null,
  });
});

/** Marks the conversation as read for the caller, together with its message notifications. */
conversationsRouter.post('/conversations/:id/read', requireAuth, async (req, res) => {
  const conv = await loadConversationFor(String(req.params.id), req.user!.id);
  await db().from('conversations').update({ [readColumn(conv, req.user!.id)]: new Date().toISOString() }).eq('id', conv.id);
  await db()
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', req.user!.id)
    .eq('type', 'message')
    .eq('data->>conversation_id', conv.id)
    .is('read_at', null);
  res.json({ ok: true });
});

/** Messages per request; the app knows the number too (Api.messagesPageSize). */
const MESSAGES_PAGE = 200;

conversationsRouter.get('/conversations/:id/messages', requireAuth, async (req, res) => {
  const conv = await loadConversationFor(String(req.params.id), req.user!.id);
  // after: what is new since then. before: the page above. Neither: the newest page, where a chat
  // opens. The message at the given time comes along (the app knows it), so that another one sent
  // at the same instant is not lost.
  const { after, before } = z.object({ after: z.string().max(40).optional(), before: z.string().max(40).optional() }).parse(req.query);
  let q = db().from('messages').select('id, sender_id, body, created_at').eq('conversation_id', conv.id).order('created_at', { ascending: Boolean(after) }).limit(MESSAGES_PAGE);
  if (after) q = q.gte('created_at', after);
  else if (before) q = q.lte('created_at', before);
  const msgs = must(await q) as { sender_id: string }[];
  if (!after) msgs.reverse(); // always sent oldest first
  res.json(msgs.map((m) => ({ ...m, is_mine: m.sender_id === req.user!.id })));
});

conversationsRouter.post('/conversations/:id/messages', requireAuth, requireNotBlocked, async (req, res) => {
  const { body } = z.object({ body: z.string().trim().min(1).max(2000) }).parse(req.body);
  const conv = await loadConversationFor(String(req.params.id), req.user!.id);
  const other = conv.report_owner_id === req.user!.id ? conv.initiator_id : conv.report_owner_id;
  const blocks = await blocksBetween(req.user!.id, other);
  if (blocks.aBlockedB || blocks.bBlockedA) throw conflict('This chat is closed.');
  // After the handover the chat stays readable but closed.
  const claimStatus = (await claimForConversation(conv))?.status;
  if (claimStatus === 'returned') throw conflict('The item was handed over. This chat is now read-only.');
  if (claimStatus === 'cancelled') throw conflict('This request has ended. This chat is now read-only.');

  const { count: recent } = await db()
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('sender_id', req.user!.id)
    .gte('created_at', new Date(Date.now() - 60_000).toISOString());
  if ((recent ?? 0) >= MESSAGES_PER_MINUTE) throw new HttpError(429, tooManyMessagesText(parseLang(req.headers['accept-language']) ?? 'ar'));

  // The two may give each other a Libyan mobile number; ID, passport and card numbers are never stored.
  const safeBody = maskChatNumbers(body); // Latin and Arabic digits

  const msg = must(
    await db().from('messages').insert({ conversation_id: conv.id, sender_id: req.user!.id, body: safeBody }).select('*').single(),
  ) as { created_at: string };
  await db().from('conversations').update({ last_message_at: msg.created_at }).eq('id', conv.id);
  // The sender has obviously read up to their own message (ignored before migration 0006).
  await db().from('conversations').update({ [readColumn(conv, req.user!.id)]: msg.created_at }).eq('id', conv.id);

  const to = conv.report_owner_id === req.user!.id ? conv.initiator_id : conv.report_owner_id;
  await notify(to, {
    type: 'message',
    text: notificationText.message({ sender: req.user!.displayName, text: maskLongNumbers(safeBody).slice(0, 120) }), // no phone number on a locked screen
    // The sender's name lets the in-app banner show it on its own under "New message".
    data: { conversation_id: conv.id, ...(req.user!.displayName ? { sender: req.user!.displayName } : {}) },
  });
  res.status(201).json({ ...msg, is_mine: true });
});
