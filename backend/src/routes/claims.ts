import { Router } from 'express';
import { z } from 'zod';
import { db, must } from '../lib/supabase.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { requireAuth, requireNotBlocked } from '../middleware/auth.js';
import { notify } from '../services/notify.js';
import { getReportRow, getReportRows, serializeReports } from '../services/reports.js';
import { openConversation } from './conversations.js';

/**
 * Ownership verification & recovery workflow.
 *  1. A claimant answers the finder's confidential question (e.g. "what is inside the wallet?").
 *  2. The finder (or an admin) compares the answer with the secret they stored and decides.
 *  3. On approval a private conversation opens so they can arrange the handover.
 *  4. Either party marks the item as returned.
 * The AI never sees the secret and never makes this decision.
 */
export const claimsRouter = Router();

claimsRouter.post('/reports/:id/claims', requireAuth, requireNotBlocked, async (req, res) => {
  const body = z
    .object({ answer: z.string().trim().min(3).max(1000), lost_report_id: z.string().uuid().nullish() })
    .parse(req.body);
  const found = await getReportRow(String(req.params.id));
  if (!found || found.type !== 'found' || !['approved', 'matched'].includes(found.status)) throw notFound('Found report not available');
  if (found.user_id === req.user!.id) throw badRequest('You cannot claim your own report');

  if (body.lost_report_id) {
    const lost = await getReportRow(body.lost_report_id);
    if (!lost || lost.user_id !== req.user!.id || lost.type !== 'lost') throw badRequest('Invalid lost report');
  }

  // Limit brute-force guessing of the secret: max 3 claims per user per day overall.
  const { count } = await db()
    .from('claims')
    .select('id', { count: 'exact', head: true })
    .eq('claimant_id', req.user!.id)
    .gte('created_at', new Date(Date.now() - 86_400_000).toISOString());
  if ((count ?? 0) >= 3) throw conflict('Claim limit reached for today');

  const { data, error } = await db()
    .from('claims')
    .insert({ found_report_id: found.id, lost_report_id: body.lost_report_id ?? null, claimant_id: req.user!.id, answer: body.answer })
    .select('*')
    .single();
  if (error?.code === '23505') throw conflict('You already have an open claim on this item');
  if (error) throw new Error(error.message);

  await notify(found.user_id, {
    type: 'claim_new',
    title: 'Someone claims the item you found',
    body: `A user says "${found.title}" belongs to them. Check their answer against your verification details.`,
    data: { claim_id: data.id, report_id: found.id },
  });
  res.status(201).json(data);
});

async function decorate(claims: any[], viewerId: string, includeSecrets: boolean) {
  const reportIds = [...new Set(claims.flatMap((c) => [c.found_report_id, c.lost_report_id].filter(Boolean)))];
  const reports = new Map((await serializeReports(await getReportRows(reportIds), viewerId)).map((r) => [r.id, r]));
  const userIds = [...new Set(claims.map((c) => c.claimant_id))];
  const { data: profiles } = userIds.length ? await db().from('profiles').select('id, display_name').in('id', userIds) : { data: [] };
  const names = new Map((profiles ?? []).map((p: any) => [p.id, p.display_name]));
  let secrets = new Map<string, string>();
  if (includeSecrets) {
    const { data } = await db().from('report_secrets').select('report_id, secret').in('report_id', claims.map((c) => c.found_report_id));
    secrets = new Map((data ?? []).map((s) => [s.report_id, s.secret]));
  }
  return claims.map((c) => ({
    ...c,
    claimant: { id: c.claimant_id, display_name: names.get(c.claimant_id) ?? 'User' },
    found_report: reports.get(c.found_report_id) ?? null,
    lost_report: c.lost_report_id ? reports.get(c.lost_report_id) ?? null : null,
    ...(includeSecrets ? { verification_secret: secrets.get(c.found_report_id) ?? null } : {}),
  }));
}

/** Claims on reports I found — includes my own secret so I can compare. */
claimsRouter.get('/claims/incoming', requireAuth, async (req, res) => {
  const { data: mine } = await db().from('reports').select('id').eq('user_id', req.user!.id).eq('type', 'found');
  const ids = (mine ?? []).map((r) => r.id);
  if (!ids.length) {
    res.json([]);
    return;
  }
  const claims = must(await db().from('claims').select('*').in('found_report_id', ids).order('created_at', { ascending: false })) as any[];
  res.json(await decorate(claims, req.user!.id, true));
});

/** Claims I made. Never includes the finder's secret. */
claimsRouter.get('/claims/mine', requireAuth, async (req, res) => {
  const claims = must(await db().from('claims').select('*').eq('claimant_id', req.user!.id).order('created_at', { ascending: false })) as any[];
  res.json(await decorate(claims, req.user!.id, false));
});

async function loadClaim(id: string) {
  const { data } = await db().from('claims').select('*').eq('id', id).maybeSingle();
  if (!data) throw notFound('Claim not found');
  const found = await getReportRow(data.found_report_id);
  if (!found) throw notFound('Report not found');
  return { claim: data, found };
}

claimsRouter.post('/claims/:id/decision', requireAuth, requireNotBlocked, async (req, res) => {
  const body = z.object({ decision: z.enum(['approve', 'reject']), note: z.string().trim().max(500).nullish() }).parse(req.body);
  const { claim, found } = await loadClaim(String(req.params.id));
  const isAdmin = req.user!.role === 'admin';
  if (found.user_id !== req.user!.id && !isAdmin) throw forbidden();
  if (claim.status !== 'pending') throw conflict(`Claim is already ${claim.status}`);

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
    const conv = await openConversation(found.id, claim.claimant_id);
    conversationId = conv.id;
    if (found.status === 'approved') await db().from('reports').update({ status: 'matched' }).eq('id', found.id);
  }

  await notify(claim.claimant_id, {
    type: 'claim_decision',
    title: status === 'approved' ? 'Your claim was accepted' : 'Your claim was not accepted',
    body:
      status === 'approved'
        ? `The finder of "${found.title}" accepted your answer. Use the in-app chat to arrange a safe handover.`
        : `The finder of "${found.title}" could not verify your ownership.${body.note ? ` Note: ${body.note}` : ''}`,
    data: { claim_id: claim.id, report_id: found.id, ...(conversationId ? { conversation_id: conversationId } : {}) },
  });
  res.json({ id: claim.id, status, conversation_id: conversationId });
});

claimsRouter.post('/claims/:id/returned', requireAuth, async (req, res) => {
  const { claim, found } = await loadClaim(String(req.params.id));
  const isAdmin = req.user!.role === 'admin';
  if (![found.user_id, claim.claimant_id].includes(req.user!.id) && !isAdmin) throw forbidden();
  if (claim.status !== 'approved') throw conflict('Only an approved claim can be marked as returned');

  must(await db().from('claims').update({ status: 'returned' }).eq('id', claim.id).select('id'));
  const ids = [found.id, claim.lost_report_id].filter(Boolean) as string[];
  await db().from('reports').update({ status: 'returned' }).in('id', ids);
  // Close any other pending claims on the same item.
  await db().from('claims').update({ status: 'rejected', decision_note: 'Item returned to its owner' }).eq('found_report_id', found.id).eq('status', 'pending');

  const other = req.user!.id === found.user_id ? claim.claimant_id : found.user_id;
  await notify(other, {
    type: 'status',
    title: 'Item marked as returned',
    body: `"${found.title}" has been marked as returned. Thank you for using Lost & Found!`,
    data: { report_id: found.id },
  });
  res.json({ id: claim.id, status: 'returned' });
});

claimsRouter.post('/claims/:id/cancel', requireAuth, async (req, res) => {
  const { claim } = await loadClaim(String(req.params.id));
  if (claim.claimant_id !== req.user!.id) throw forbidden();
  if (claim.status !== 'pending') throw conflict(`Claim is already ${claim.status}`);
  must(await db().from('claims').update({ status: 'cancelled' }).eq('id', claim.id).select('id'));
  res.json({ id: claim.id, status: 'cancelled' });
});
