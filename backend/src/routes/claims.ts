import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db, must } from '../lib/supabase.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { requireAuth, requireNotBlocked } from '../middleware/auth.js';
import { notify } from '../services/notify.js';
import { notificationText, parseLang } from '../services/notificationText.js';
import { contactStates, DAILY_LIMIT, dailyLimitText, refusalText } from '../services/contactLimits.js';
import { getReportRow, getReportRows, OPEN_STATUSES, serializeReports, type ReportRow } from '../services/reports.js';
import { openConversation } from './conversations.js';
import { blocksBetween } from '../services/userBlocks.js';
import { maskLongNumbers } from '../lib/privacy.js';
import {
  CODE_TTL_MS,
  codeMatches,
  completeHandover,
  findLinkedReport,
  generateCode,
  handoverRoles,
  hashCode,
  MAX_ATTEMPTS,
  normalizeCode,
  QR_PREFIX,
  roleOf,
} from '../services/handover.js';

/**
 * Contact requests — the only way a private chat can start.
 *
 *  - On a FOUND report, the owner of the lost item sends "This is mine" with a
 *    private detail as proof (contents, marks, lock-screen picture…). The finder,
 *    who holds the item, compares it and accepts or rejects.
 *  - On a LOST report, a finder sends "I found it" with a description of the item.
 *    The owner checks it and accepts or rejects.
 *  - Accepting opens the private chat. At the meeting the receiver shows a one-time
 *    handover code and the other side scans it, which records the return.
 *
 * Privacy: the request message and the finder's stored verification detail are
 * shown only to the two people involved. Administrators never see them and cannot
 * decide a request. The AI never sees them either.
 */
export const claimsRouter = Router();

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
  const blocks = await blocksBetween(uid, target.user_id);
  if (blocks.aBlockedB) throw conflict('You blocked this person. Unblock them from your profile to send a request.');
  if (blocks.bBlockedA) throw conflict('You cannot send a request on this report.');

  // Repeating a request is a nuisance, and a way to guess the finder's private detail.
  const lang = parseLang(req.headers['accept-language']) ?? 'ar';
  const state = (await contactStates([target.id], uid)).get(target.id)!;
  const refusal = refusalText(state, lang);
  if (refusal) throw conflict(refusal);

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
  if ((count ?? 0) >= DAILY_LIMIT) throw conflict(dailyLimitText(lang));

  // Sent from the report page rather than a match card: link the requester's own matched
  // report anyway, so accepting and the handover close both reports.
  let requesterReportId = body.requester_report_id ?? null;
  let matchId = body.match_id ?? null;
  if (!requesterReportId && !matchId) {
    const linked = await findLinkedReport(target.id, uid);
    if (linked) ({ reportId: requesterReportId, matchId } = linked);
  }

  const { data, error } = await db()
    .from('claims')
    .insert({
      report_id: target.id,
      requester_report_id: requesterReportId,
      match_id: matchId,
      requester_id: uid,
      // Full ID / passport / phone numbers are never passed on (anti-phishing).
      message: maskLongNumbers(body.message),
    })
    .select('*')
    .single();
  if (error?.code === '23505') throw conflict(refusalText({ state: 'pending' }, lang)!); // sent twice at the same moment
  if (error) throw new Error(error.message);

  await notify(target.user_id, {
    type: 'claim_new',
    text: isOwnershipClaim(target)
      ? notificationText.claimOwnership({ title: target.title })
      : notificationText.claimFound({ title: target.title }),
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
  if (status === 'approved' && !OPEN_STATUSES.includes(target.status)) {
    throw conflict(target.status === 'returned' ? 'The item was already handed over' : 'This request has ended. This chat is now read-only.');
  }
  if (status === 'approved') {
    // One of them blocked the other a moment ago (blocking ends the waiting requests too).
    const blocks = await blocksBetween(req.user!.id, claim.requester_id);
    if (blocks.aBlockedB || blocks.bBlockedA) throw conflict('This request has ended. This chat is now read-only.');
  }
  // Only while it waits: it may have been cancelled, or ended by a handover, a moment ago.
  const decided = must(
    await db()
      .from('claims')
      .update({ status, decided_by: req.user!.id, decision_note: body.note ? maskLongNumbers(body.note) : null })
      .eq('id', claim.id)
      .eq('status', 'pending')
      .select('id'),
  ) as { id: string }[];
  if (!decided.length) throw conflict('This request has ended. This chat is now read-only.');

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
    text:
      status === 'approved'
        ? notificationText.claimAccepted({ title: target.title })
        : notificationText.claimRejected({ title: target.title, ownership, note: body.note ? maskLongNumbers(body.note) : body.note }),
    data: { claim_id: claim.id, report_id: target.id, ...(conversationId ? { conversation_id: conversationId } : {}) },
  });
  res.json({ id: claim.id, status, conversation_id: conversationId });
});

// ---------------------------------------------------------------------------
// Verified handover (services/handover.ts, migration 0008). The receiver shows a
// one-time code (QR + 6 digits); the giver scans or types it. No notification is
// sent: both people are together and both screens update.
// ---------------------------------------------------------------------------

/** Old one-tap "mark as returned": either side could close the request alone. */
claimsRouter.post('/claims/:id/returned', requireAuth, async () => {
  throw conflict('Update the app: the handover is now confirmed with the handover code in the chat.');
});

/** A handover needs an accepted request on an item that nobody received yet. */
function checkHandoverOpen(claim: { status: string }, target: ReportRow) {
  if (claim.status === 'returned' || target.status === 'returned') throw conflict('The item was already handed over');
  if (claim.status !== 'approved') throw conflict('This request has ended. This chat is now read-only.');
}

async function loadHandover(id: string, userId: string) {
  const { claim, target } = await loadClaim(id);
  const role = roleOf(userId, handoverRoles(claim, target));
  if (!role) throw forbidden();
  return { claim, target, role };
}

const LOCKED = 'Too many wrong codes. A new code can be shown in 10 minutes.';

// On top of the five tries per code: one person cannot keep guessing across requests and codes.
const guesses = rateLimit({
  windowMs: 10 * 60_000,
  limit: 20,
  keyGenerator: (req) => req.user!.id,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many tries. Wait a few minutes.' },
});

/** Both sides poll this while the handover screens are open. */
claimsRouter.get('/claims/:id/handover', requireAuth, async (req, res) => {
  const { claim, role } = await loadHandover(String(req.params.id), req.user!.id);
  const { data: code } = await db().from('handover_codes').select('expires_at, attempts').eq('claim_id', claim.id).maybeSingle();
  const live = !!code && Date.parse(code.expires_at) > Date.now();
  // locked: five wrong codes; a new code can be made once this one would have run out.
  res.json({ claim_id: claim.id, status: claim.status, role, code_active: live && code.attempts < MAX_ATTEMPTS, locked: live && code.attempts >= MAX_ATTEMPTS });
});

/** Receiver: a fresh one-time code (replaces any previous one). */
claimsRouter.post('/claims/:id/handover-code', requireAuth, requireNotBlocked, async (req, res) => {
  const { claim, target, role } = await loadHandover(String(req.params.id), req.user!.id);
  if (role !== 'receiver') throw forbidden('Only the person receiving the item shows the code');
  checkHandoverOpen(claim, target);

  // Five wrong codes: the next one only when that one would have run out. Otherwise every new code
  // brings five more guesses, as fast as the screen asks for them.
  const { data: last } = await db().from('handover_codes').select('expires_at, attempts').eq('claim_id', claim.id).maybeSingle();
  if (last && last.attempts >= MAX_ATTEMPTS && Date.parse(last.expires_at) > Date.now()) throw conflict(LOCKED);

  const code = generateCode();
  const expiresAt = new Date(Date.now() + CODE_TTL_MS).toISOString();
  must(
    await db()
      .from('handover_codes')
      .upsert({ claim_id: claim.id, code_hash: hashCode(claim.id, code), expires_at: expiresAt, attempts: 0, created_at: new Date().toISOString() })
      .select('claim_id'),
  );
  res.json({ code, qr: `${QR_PREFIX}:${claim.id}:${code}`, expires_at: expiresAt });
});

/** Giver: confirms the handover with the scanned QR or the typed 6 digits. */
claimsRouter.post('/claims/:id/handover', requireAuth, requireNotBlocked, guesses, async (req, res) => {
  const body = z.object({ code: z.string().trim().min(6).max(120) }).parse(req.body);
  const { claim, target, role } = await loadHandover(String(req.params.id), req.user!.id);
  if (role !== 'giver') throw forbidden('Only the person handing over the item confirms the handover');
  if (claim.status === 'returned') {
    res.json({ id: claim.id, status: 'returned' });
    return;
  }
  checkHandoverOpen(claim, target);

  // A QR from another request is a mistake, not a wrong guess.
  const parts = body.code.split(':');
  if (parts.length === 3 && parts[0] === QR_PREFIX && parts[1] !== claim.id) throw badRequest('This code belongs to another request.');
  const code = normalizeCode(body.code);
  if (!code) throw badRequest('Enter the 6-digit code.');

  const { data: row } = await db().from('handover_codes').select('*').eq('claim_id', claim.id).maybeSingle();
  if (!row || Date.parse(row.expires_at) <= Date.now()) throw conflict('The code has expired. Ask the owner to open the handover code again.');
  if (row.attempts >= MAX_ATTEMPTS) throw conflict('Too many wrong codes. Ask the owner to open the handover code again.');

  // Counted before it is compared, and only from the count just read: of many tries sent at the same
  // moment, one is compared and the others are refused.
  const counted = must(await db().from('handover_codes').update({ attempts: row.attempts + 1 }).eq('claim_id', claim.id).eq('attempts', row.attempts).select('claim_id')) as unknown[];
  if (!counted.length) throw conflict('Another code is being checked. Try again.');
  if (!codeMatches(claim.id, code, row.code_hash)) {
    const left = MAX_ATTEMPTS - row.attempts - 1;
    throw badRequest(left > 0 ? `Wrong code. ${left} tries left.` : 'Too many wrong codes. Ask the owner to open the handover code again.');
  }

  await completeHandover(claim, target);
  res.json({ id: claim.id, status: 'returned' });
});

claimsRouter.post('/claims/:id/cancel', requireAuth, async (req, res) => {
  const { claim } = await loadClaim(String(req.params.id));
  if (claim.requester_id !== req.user!.id) throw forbidden();
  if (claim.status !== 'pending') throw conflict(`Request is already ${claim.status}`);
  must(await db().from('claims').update({ status: 'cancelled' }).eq('id', claim.id).select('id'));
  res.json({ id: claim.id, status: 'cancelled' });
});
