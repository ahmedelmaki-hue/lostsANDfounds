import { Router } from 'express';
import { z } from 'zod';
import { db, must } from '../lib/supabase.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import { requireAuth, requireNotBlocked } from '../middleware/auth.js';
import { notify } from '../services/notify.js';
import { getReportRow, PUBLIC_STATUSES } from '../services/reports.js';
import { maskLongNumbers } from '../lib/privacy.js';

/**
 * In-platform messaging between the owner and the finder.
 * Neither side ever sees the other's phone number — only a display name.
 * A conversation can only be opened by accepting a contact request
 * (see routes/claims.ts); there is no endpoint to open one directly.
 * Messages are private to the two parties (administrators cannot read them).
 */
export const conversationsRouter = Router();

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

/** Conversation header: what the chat is about (the app shows a safety notice for official documents). */
conversationsRouter.get('/conversations/:id', requireAuth, async (req, res) => {
  const conv = await loadConversationFor(String(req.params.id), req.user!.id);
  const { data: report } = await db().from('reports').select('id, title, type, category').eq('id', conv.report_id).maybeSingle();
  res.json({ id: conv.id, report });
});

conversationsRouter.get('/conversations/:id/messages', requireAuth, async (req, res) => {
  const conv = await loadConversationFor(String(req.params.id), req.user!.id);
  const after = typeof req.query.after === 'string' ? req.query.after : null;
  let q = db().from('messages').select('id, sender_id, body, created_at').eq('conversation_id', conv.id).order('created_at').limit(200);
  if (after) q = q.gt('created_at', after);
  const msgs = must(await q) as { sender_id: string }[];
  res.json(msgs.map((m) => ({ ...m, is_mine: m.sender_id === req.user!.id })));
});

conversationsRouter.post('/conversations/:id/messages', requireAuth, requireNotBlocked, async (req, res) => {
  const { body } = z.object({ body: z.string().trim().min(1).max(2000) }).parse(req.body);
  const conv = await loadConversationFor(String(req.params.id), req.user!.id);

  // Discourage sharing phone numbers in chat: mask long digit sequences.
  const safeBody = maskLongNumbers(body); // Latin and Arabic digits

  const msg = must(
    await db().from('messages').insert({ conversation_id: conv.id, sender_id: req.user!.id, body: safeBody }).select('*').single(),
  ) as { created_at: string };
  await db().from('conversations').update({ last_message_at: msg.created_at }).eq('id', conv.id);

  const to = conv.report_owner_id === req.user!.id ? conv.initiator_id : conv.report_owner_id;
  await notify(to, {
    type: 'message',
    title: `New message from ${req.user!.displayName ?? 'a user'}`,
    body: safeBody.slice(0, 120),
    data: { conversation_id: conv.id },
  });
  res.status(201).json({ ...msg, is_mine: true });
});
