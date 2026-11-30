import { Router } from 'express';
import { z } from 'zod';
import { db, must } from '../lib/supabase.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { requireAuth, requireNotBlocked } from '../middleware/auth.js';
import { notify } from '../services/notify.js';
import { getReportRow, getReportRows, serializeReports, type ReportRow } from '../services/reports.js';
import { openConversation } from './conversations.js';
import { maskLongNumbers } from '../lib/privacy.js';

/**
 * Contact requests — the only way a private chat can start.
 *
 *  - On a FOUND report, the owner of the lost item sends "This is mine" with a
 *    private detail as proof (contents, marks, lock-screen picture…). The finder,
 *    who holds the item, compares it and accepts or rejects.
 *  - On a LOST report, a finder sends "I found it" with a description of the item.
 *    The owner checks it and accepts or rejects.
 *  - Accepting opens the private chat; either side then marks the item returned.
 *
 * Privacy: the request message and the finder's stored verification detail are
 * shown only to the two people involved. Administrators never see them and cannot
 * decide a request. The AI never sees them either.
 */
export const claimsRouter = Router();

/** Max new requests per user per day (limits guessing a finder's detail and spam). */
const DAILY_LIMIT = 3;

const isOwnershipClaim = (target: Pick<ReportRow, 'type'>) => target.type === 'found';

claimsRouter.post('/reports/:id/claims', requireAuth, requireNotBlocked, async (req, res) => {
  const body = z
    .object({
      message: z.string().trim().min(3).max(1000),
      requester_report_id: z.string().uuid().nullish(),
      match_id: z.string().uuid().nullish(),
    })
    .parse(req.body);
  const uid = req.user!.id;

  const target = await getReportRow(String(req.params.id));
  if (!target || !['approved', 'matched'].includes(target.status)) throw notFound('Report not available');
  if (target.user_id === uid) throw badRequest('You cannot send a request on your own report');

  // Optional link to the requester's own report of the opposite type.
  if (body.requester_report_id) {
    const own = await getReportRow(body.requester_report_id);
    if (!own || own.user_id !== uid || own.type === target.type) throw badRequest('Invalid linked report');
  }
  // Optional link to an AI match between the two reports.
  if (body.match_id) {
    const { data: m } = await db().from('matches').select('lost_report_id, found_report_id').eq('id', body.match_id).maybeSingle();
    if (!m || ![m.lost_report_id, m.found_report_id].includes(target.id)) throw badRequest('Invalid match');
  }

  const { count } = await db()
    .from('claims')
    .select('id', { count: 'exact', head: true })
    .eq('requester_id', uid)
    .gte('created_at', new Date(Date.now() - 86_400_000).toISOString());
  if ((count ?? 0) >= DAILY_LIMIT) throw conflict('Request limit reached for today');

  const { data, error } = await db()
    .from('claims')
    .insert({
      report_id: target.id,
      requester_report_id: body.requester_report_id ?? null,
      match_id: body.match_id ?? null,
      requester_id: uid,
      // Full ID / passport / phone numbers are never passed on (anti-phishing).
      message: maskLongNumbers(body.message),
    })
    .select('*')
    .single();
  if (error?.code === '23505') throw conflict('You already have an open request on this report');
  if (error) throw new Error(error.message);

  await notify(target.user_id, {
    type: 'claim_new',
    ...(isOwnershipClaim(target)
      ? {
          title: 'Someone says the item you found is theirs',
          body: `A user claims "${target.title}". Compare their detail with the item before accepting.`,
        }
      : {
          title: 'Someone may have found your item',
          body: `A user says they found "${target.title}". Check their description before accepting.`,
        }),
    data: { claim_id: data.id, report_id: target.id },
  });
  res.status(201).json({ id: data.id, status: data.status });
});

/** Shapes requests for the app. The finder's verification detail is added only for the report owner. */
async function decorate(claims: any[], viewerId: string, asOwner: boolean) {
  const reportIds = [...new Set(claims.flatMap((c) => [c.report_id, c.requester_report_id].filter(Boolean)))];
  const reports = new Map((await serializeReports(await getReportRows(reportIds), viewerId)).map((r) => [r.id, r]));
  const userIds = [...new Set(claims.map((c) => c.requester_id))];
  const { data: profiles } = userIds.length ? await db().from('profiles').select('id, display_name').in('id', userIds) : { data: [] };
  const names = new Map((profiles ?? []).map((p: any) => [p.id, p.display_name]));
  let secrets = new Map<string, string>();
  if (asOwner && claims.length) {
    const { data } = await db().from('report_secrets').select('report_id, secret').in('report_id', [...new Set(claims.map((c) => c.report_id))]);
    secrets = new Map((data ?? []).map((s) => [s.report_id, s.secret]));
  }
  return claims.map((c) => {
    const report = reports.get(c.report_id) ?? null;
    return {
      id: c.id,
      status: c.status,
      kind: report?.type === 'lost' ? 'found_it' : 'ownership',
      message: c.message,
      decision_note: c.decision_note,
      created_at: c.created_at,
      requester: { id: c.requester_id, display_name: names.get(c.requester_id) ?? 'User' },
      report,
      requester_report: c.requester_report_id ? reports.get(c.requester_report_id) ?? null : null,
      ...(asOwner ? { verification_secret: secrets.get(c.report_id) ?? null } : {}),
    };
  });
}

/** Requests on my reports — includes my own verification detail so I can compare. */
claimsRouter.get('/claims/incoming', requireAuth, async (req, res) => {
  const { data: mine } = await db().from('reports').select('id').eq('user_id', req.user!.id);
  const ids = (mine ?? []).map((r) => r.id);
  if (!ids.length) {
    res.json([]);
    return;
  }
  const claims = must(await db().from('claims').select('*').in('report_id', ids).order('created_at', { ascending: false })) as any[];
  res.json(await decorate(claims, req.user!.id, true));
});

/** Requests I sent. Never includes the other side's verification detail. */
claimsRouter.get('/claims/mine', requireAuth, async (req, res) => {
  const claims = must(await db().from('claims').select('*').eq('requester_id', req.user!.id).order('created_at', { ascending: false })) as any[];
  res.json(await decorate(claims, req.user!.id, false));
});

async function loadClaim(id: string) {
  const { data } = await db().from('claims').select('*').eq('id', id).maybeSingle();
  if (!data) throw notFound('Request not found');
  const target = await getReportRow(data.report_id);
  if (!target) throw notFound('Report not found');
  return { claim: data, target };
}

/** Only the report owner decides. Accepting opens the private chat. */
claimsRouter.post('/claims/:id/decision', requireAuth, requireNotBlocked, async (req, res) => {
  const body = z.object({ decision: z.enum(['approve', 'reject']), note: z.string().trim().max(500).nullish() }).parse(req.body);
  const { claim, target } = await loadClaim(String(req.params.id));
  if (target.user_id !== req.user!.id) throw forbidden('Only the owner of the report can answer this request');
  if (claim.status !== 'pending') throw conflict(`Request is already ${claim.status}`);

  const status = body.decision === 'approve' ? 'approved' : 'rejected';
  must(
    await db()
      .from('claims')
      .update({ status, decided_by: req.user!.id, decision_note: body.note ?? null })
      .eq('id', claim.id)
      .select('id'),
  );

  let conversationId: string | null = null;
  if (status === 'approved') {
    const conv = await openConversation(target.id, claim.requester_id, claim.match_id);
    conversationId = conv.id;
    const ids = [target.id, claim.requester_report_id].filter(Boolean) as string[];
    await db().from('reports').update({ status: 'matched' }).in('id', ids).eq('status', 'approved');
  }

  const ownership = isOwnershipClaim(target);
  await notify(claim.requester_id, {
    type: 'claim_decision',
    title: status === 'approved' ? 'Your request was accepted' : 'Your request was not accepted',
    body:
      status === 'approved'
        ? `"${target.title}": the chat is open. Arrange a safe handover in a public place.`
        : `"${target.title}": ${ownership ? 'the finder could not verify your ownership' : 'the owner did not recognise the item'}.${body.note ? ` Note: ${body.note}` : ''}`,
    data: { claim_id: claim.id, report_id: target.id, ...(conversationId ? { conversation_id: conversationId } : {}) },
  });
  res.json({ id: claim.id, status, conversation_id: conversationId });
});

claimsRouter.post('/claims/:id/returned', requireAuth, async (req, res) => {
  const { claim, target } = await loadClaim(String(req.params.id));
  if (![target.user_id, claim.requester_id].includes(req.user!.id)) throw forbidden();
  if (claim.status !== 'approved') throw conflict('Only an accepted request can be marked as returned');

  must(await db().from('claims').update({ status: 'returned' }).eq('id', claim.id).select('id'));
  const ids = [target.id, claim.requester_report_id].filter(Boolean) as string[];
  await db().from('reports').update({ status: 'returned' }).in('id', ids);
  // Close any other pending requests on the same report.
  await db().from('claims').update({ status: 'rejected', decision_note: 'Item returned to its owner' }).eq('report_id', target.id).eq('status', 'pending');

  const other = req.user!.id === target.user_id ? claim.requester_id : target.user_id;
  await notify(other, {
    type: 'status',
    title: 'Item marked as returned',
    body: `"${target.title}" has been marked as returned. Thank you for using Lost & Found!`,
    data: { report_id: target.id },
  });
  res.json({ id: claim.id, status: 'returned' });
});

claimsRouter.post('/claims/:id/cancel', requireAuth, async (req, res) => {
  const { claim } = await loadClaim(String(req.params.id));
  if (claim.requester_id !== req.user!.id) throw forbidden();
  if (claim.status !== 'pending') throw conflict(`Request is already ${claim.status}`);
  must(await db().from('claims').update({ status: 'cancelled' }).eq('id', claim.id).select('id'));
  res.json({ id: claim.id, status: 'cancelled' });
});
