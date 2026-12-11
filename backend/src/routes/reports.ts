import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config.js';
import { db, must, PHOTO_BUCKET } from '../lib/supabase.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { requireAuth, requireNotBlocked } from '../middleware/auth.js';
import { enqueueAnalysis, enqueueMatching } from '../matching/queue.js';
import { notify } from '../services/notify.js';
import { notificationText } from '../services/notificationText.js';
import { getReportRow, getReportRows, OPEN_STATUSES, PUBLIC_STATUSES, serializeReport, serializeReports, type ReportRow } from '../services/reports.js';
import { isNoPhotoCategory, maskLongNumbers } from '../lib/privacy.js';
import { inServiceArea, SERVICE_CITY } from '../lib/serviceArea.js';

export const reportsRouter = Router();

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');

const CreateReport = z
  .object({
    type: z.enum(['lost', 'found']),
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().max(2000).default(''),
    category: z.string().min(2).max(40),
    color: z.string().trim().max(40).nullish(),
    brand: z.string().trim().max(60).nullish(),
    event_date: dateStr,
    lat: z.number().min(-90).max(90).nullish(),
    lng: z.number().min(-180).max(180).nullish(),
    city: z.string().trim().max(60).nullish(),
    address_text: z.string().trim().max(200).nullish(),
    photos: z.array(z.string().max(300)).max(5).default([]),
    secret: z.string().trim().min(3).max(500).nullish(),
  })
  .refine((v) => (v.lat == null) === (v.lng == null), { message: 'lat and lng must be given together' })
  .refine((v) => v.event_date <= new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), {
    message: 'event_date cannot be in the future',
  });

const ListQuery = z.object({
  type: z.enum(['lost', 'found']).optional(),
  category: z.string().optional(),
  city: z.string().optional(),
  q: z.string().trim().max(100).optional(),
  from: dateStr.optional(),
  to: dateStr.optional(),
  // No bounding-box filter: exact locations are private (see serializeReports),
  // and filtering by a shrinking box would reveal them indirectly.
  limit: z.coerce.number().int().min(1).max(200).default(30),
  offset: z.coerce.number().int().min(0).default(0),
});

const point = (lat?: number | null, lng?: number | null) => (lat != null && lng != null ? `SRID=4326;POINT(${lng} ${lat})` : null);

/** Escape characters that have meaning in PostgREST filter strings. */
const escapeLike = (s: string) => s.replace(/[%_,()\\*]/g, ' ');

reportsRouter.get('/categories', async (_req, res) => {
  res.json(must(await db().from('categories').select('*').order('sort_order')));
});

reportsRouter.get('/reports', requireAuth, async (req, res) => {
  const q = ListQuery.parse(req.query);
  let query = db()
    .from('reports_public')
    .select('*', { count: 'exact' })
    .in('status', OPEN_STATUSES)
    .order('created_at', { ascending: false })
    .range(q.offset, q.offset + q.limit - 1);
  if (q.type) query = query.eq('type', q.type);
  if (q.category) query = query.eq('category', q.category);
  if (q.city) query = query.ilike('city', escapeLike(q.city));
  if (q.from) query = query.gte('event_date', q.from);
  if (q.to) query = query.lte('event_date', q.to);
  if (q.q) {
    const term = escapeLike(q.q);
    // Descriptions of FOUND reports are private, so keyword search must not match them —
    // otherwise searching "bank card" would reveal which found wallet mentions one.
    query = query.or(`title.ilike.*${term}*,brand.ilike.*${term}*,and(type.eq.lost,description.ilike.*${term}*)`);
  }
  const { data, error, count } = await query;
  if (error) throw new Error(error.message);
  res.json({ items: await serializeReports(data as ReportRow[], req.user!.id), total: count ?? 0 });
});

reportsRouter.get('/reports/mine', requireAuth, async (req, res) => {
  const rows = must(
    await db().from('reports_public').select('*').eq('user_id', req.user!.id).order('created_at', { ascending: false }),
  ) as ReportRow[];
  res.json(await serializeReports(rows, req.user!.id));
});

reportsRouter.get('/reports/:id', requireAuth, async (req, res) => {
  const row = await getReportRow(String(req.params.id));
  const isOwner = row?.user_id === req.user!.id;
  const isAdmin = req.user!.role === 'admin';
  if (!row || (!PUBLIC_STATUSES.includes(row.status) && !isOwner && !isAdmin)) throw notFound('Report not found');

  const out: Record<string, unknown> = await serializeReport(row, req.user!.id, { admin: isAdmin });
  if (isOwner) {
    const { data } = await db().from('report_secrets').select('secret').eq('report_id', row.id).maybeSingle();
    out.secret = data?.secret ?? null;
    const { data: r } = await db().from('reports').select('rejection_reason').eq('id', row.id).single();
    out.rejection_reason = r?.rejection_reason ?? null;
    // The close sheet warns that closing ends this request and its chat.
    const [accepted] = await acceptedRequests(row.id);
    if (accepted) {
      const otherId = accepted.report_id === row.id ? accepted.requester_id : (await getReportRow(accepted.report_id))?.user_id;
      const { data: p } = otherId ? await db().from('profiles').select('display_name').eq('id', otherId).maybeSingle() : { data: null };
      out.accepted_with = p?.display_name ?? 'User';
    } else out.accepted_with = null;
  }
  res.json(out);
});

reportsRouter.post('/reports', requireAuth, requireNotBlocked, async (req, res) => {
  const body = CreateReport.parse(req.body);
  const uid = req.user!.id;

  // Photos must have been uploaded by this user into their own folder.
  if (body.photos.some((p) => !p.startsWith(`${uid}/`))) throw badRequest('Invalid photo path');
  // Official documents and cash are never photographed: a fake "found passport" photo is a
  // phishing lure, a real one exposes personal data, and a photo of cash reveals the amount
  // (the owner's proof). They are described in words only.
  if (isNoPhotoCategory(body.category) && body.photos.length) throw badRequest('Photos are not allowed for documents or cash. Describe the item in words.');

  const { data: cat } = await db().from('categories').select('slug').eq('slug', body.category).maybeSingle();
  if (!cat) throw badRequest('Unknown category');

  if (body.lat != null && body.lng != null && !inServiceArea({ lat: body.lat, lng: body.lng })) {
    throw badRequest('The service currently covers Tripoli only. Choose a location in Tripoli.');
  }

  // Simple anti-spam: at most 10 reports per user per 24 hours.
  const { count } = await db()
    .from('reports')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', uid)
    .gte('created_at', new Date(Date.now() - 86_400_000).toISOString());
  if ((count ?? 0) >= 10) throw conflict('Daily report limit reached. Please try again tomorrow.');

  const autoApprove = env().AUTO_APPROVE_REPORTS;
  const created = must(
    await db()
      .from('reports')
      .insert({
        user_id: uid,
        type: body.type,
        // Long numbers (phone, ID, passport, card) are never stored in public text.
        title: maskLongNumbers(body.title),
        description: maskLongNumbers(body.description),
        category: body.category,
        color: body.color || null,
        brand: body.brand || null,
        event_date: body.event_date,
        location: point(body.lat, body.lng),
        // The service covers Tripoli only (see lib/serviceArea.ts).
        city: SERVICE_CITY,
        address_text: body.address_text || null,
        photos: body.photos,
        status: autoApprove ? 'approved' : 'pending',
      })
      .select('id')
      .single(),
  ) as { id: string };

  if (body.secret) {
    await db().from('report_secrets').insert({ report_id: created.id, secret: body.secret });
  }

  // AI analysis runs in the background; matching follows once the report is approved.
  enqueueAnalysis(created.id, autoApprove);

  const row = await getReportRow(created.id);
  res.status(201).json(await serializeReport(row!, uid));
});

const UpdateReport = z.object({
  title: z.string().trim().min(3).max(120).optional(),
  description: z.string().trim().max(2000).optional(),
  color: z.string().trim().max(40).nullish(),
  brand: z.string().trim().max(60).nullish(),
  secret: z.string().trim().min(3).max(500).optional(),
  status: z.enum(['closed']).optional(),
});

reportsRouter.patch('/reports/:id', requireAuth, requireNotBlocked, async (req, res) => {
  const body = UpdateReport.parse(req.body);
  const row = await getReportRow(String(req.params.id));
  if (!row) throw notFound();
  if (row.user_id !== req.user!.id) throw forbidden();

  // Older apps close a report with PATCH { status: 'closed' }.
  const { secret, status, ...rest } = body;
  if (status === 'closed') await closeReport(row, null);
  const fields = {
    ...rest,
    ...(rest.title !== undefined ? { title: maskLongNumbers(rest.title) } : {}),
    ...(rest.description !== undefined ? { description: maskLongNumbers(rest.description) } : {}),
  };
  const textChanged = body.title !== undefined || body.description !== undefined || body.color !== undefined || body.brand !== undefined;
  if (Object.keys(fields).length) {
    must(await db().from('reports').update({ ...fields, ...(textChanged ? { ai_status: 'pending' } : {}) }).eq('id', row.id).select('id'));
  }
  if (secret) await db().from('report_secrets').upsert({ report_id: row.id, secret });
  if (textChanged) enqueueAnalysis(row.id, PUBLIC_STATUSES.includes(row.status) && row.status !== 'returned');

  res.json(await serializeReport((await getReportRow(row.id))!, req.user!.id));
});

// ---------------------------------------------------------------------------
// Closing, reopening and deleting (migration 0010).
// Deleting a report also deletes its requests and chats (foreign keys cascade),
// including the OTHER person's chat. So an owner may delete a report only while
// no request on it was accepted; otherwise they close it, which keeps the chat.
// Administrators can always delete.
// ---------------------------------------------------------------------------

const CloseReport = z.object({ reason: z.enum(['found_myself', 'returned_outside', 'not_needed']).nullish() });

/** Ends the pending requests that involve this report, telling the people waiting. */
async function endPendingRequests(row: ReportRow, deleted: boolean) {
  // Requests other people sent on this report: rejected, and they are told why.
  const { data: incoming } = await db()
    .from('claims')
    .update({ status: 'rejected', decision_note: deleted ? 'Report deleted by its owner' : 'Report closed by its owner' })
    .eq('report_id', row.id)
    .eq('status', 'pending')
    .select('id, requester_id');
  await Promise.all(
    (incoming ?? []).map((c: { id: string; requester_id: string }) =>
      notify(c.requester_id, {
        type: 'claim_decision',
        text: notificationText.requestEnded({ title: row.title, deleted }),
        data: { claim_id: c.id },
      }),
    ),
  );
  // Requests the owner sent with this report attached: no longer needed.
  await db().from('claims').update({ status: 'cancelled' }).eq('requester_report_id', row.id).eq('status', 'pending');
}

type AcceptedClaim = { id: string; report_id: string; requester_id: string; requester_report_id: string | null };

/** Accepted requests (chat open, no handover yet) that involve this report on either side. */
async function acceptedRequests(reportId: string): Promise<AcceptedClaim[]> {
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

async function closeReport(row: ReportRow, reason: string | null) {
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
  await endPendingRequests(row, false);
}

reportsRouter.post('/reports/:id/close', requireAuth, async (req, res) => {
  const { reason } = CloseReport.parse(req.body ?? {});
  const row = await getReportRow(String(req.params.id));
  if (!row) throw notFound();
  if (row.user_id !== req.user!.id) throw forbidden();
  await closeReport(row, reason ?? null);
  res.json(await serializeReport((await getReportRow(row.id))!, req.user!.id));
});

/** Undo a close: back to the status it had (no new review), and matching resumes. */
reportsRouter.post('/reports/:id/reopen', requireAuth, requireNotBlocked, async (req, res) => {
  const row = await getReportRow(String(req.params.id));
  if (!row) throw notFound();
  if (row.user_id !== req.user!.id) throw forbidden();
  if (row.status !== 'closed') throw conflict('Only a closed report can be reopened.');
  const { data: prev } = await db().from('reports').select('closed_from').eq('id', row.id).maybeSingle();
  let back = prev?.closed_from && prev.closed_from !== 'closed' ? (prev.closed_from as string) : 'pending';
  // Closed by an older server while a request was accepted: that request has since ended.
  if (back === 'matched' && !(await acceptedRequests(row.id)).length) back = 'approved';
  const withReason = await db().from('reports').update({ status: back, close_reason: null, closed_from: null }).eq('id', row.id);
  if (withReason.error) must(await db().from('reports').update({ status: back }).eq('id', row.id).select('id'));
  if (['approved', 'matched'].includes(back)) enqueueMatching(row.id);
  res.json(await serializeReport((await getReportRow(row.id))!, req.user!.id));
});

reportsRouter.delete('/reports/:id', requireAuth, async (req, res) => {
  const row = await getReportRow(String(req.params.id));
  if (!row) throw notFound();
  const isAdmin = req.user!.role === 'admin';
  if (row.user_id !== req.user!.id && !isAdmin) throw forbidden();

  if (!isAdmin) {
    // A returned item is the recorded recovery; an accepted request has a chat the other person relies on.
    if (row.status === 'returned') throw conflict('A returned item stays on record and cannot be deleted.');
    const { count } = await db()
      .from('claims')
      .select('id', { count: 'exact', head: true })
      .or(`report_id.eq.${row.id},requester_report_id.eq.${row.id}`)
      .in('status', ['approved', 'returned']);
    if ((count ?? 0) > 0) throw conflict('This report has an accepted request and a chat. Close it instead of deleting it.');
    await endPendingRequests(row, true);
  }

  if (row.photos.length) await db().storage.from(PHOTO_BUCKET).remove(row.photos);
  must(await db().from('reports').delete().eq('id', row.id).select('id'));
  res.status(204).end();
});

reportsRouter.post('/reports/:id/flag', requireAuth, requireNotBlocked, async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(3).max(500) }).parse(req.body);
  const row = await getReportRow(String(req.params.id));
  if (!row) throw notFound();
  const { error } = await db().from('flags').insert({ report_id: row.id, reporter_id: req.user!.id, reason });
  if (error?.code === '23505') throw conflict('You already reported this post');
  if (error) throw new Error(error.message);
  res.status(201).json({ ok: true });
});

// ---------------------------------------------------------------------------
// Matches
// ---------------------------------------------------------------------------

reportsRouter.get('/reports/:id/matches', requireAuth, async (req, res) => {
  const row = await getReportRow(String(req.params.id));
  if (!row) throw notFound();
  if (row.user_id !== req.user!.id && req.user!.role !== 'admin') throw forbidden();

  const col = row.type === 'lost' ? 'lost_report_id' : 'found_report_id';
  const otherCol = row.type === 'lost' ? 'found_report_id' : 'lost_report_id';
  const matches = must(
    await db().from('matches').select('*').eq(col, row.id).neq('status', 'dismissed').order('score', { ascending: false }),
  ) as Record<string, any>[];

  const others = await getReportRows(matches.map((m) => m[otherCol]));
  // A report already handed over is no longer a candidate for anyone else.
  const visible = others.filter((o) => OPEN_STATUSES.includes(o.status));
  const serialized = new Map((await serializeReports(visible, req.user!.id)).map((r) => [r.id, r]));
  res.json(
    matches
      .filter((m) => serialized.has(m[otherCol]))
      .map((m) => ({
        id: m.id,
        score: Number(m.score),
        ai_score: m.ai_score == null ? null : Number(m.ai_score),
        filter_score: Number(m.filter_score),
        // Rounded to whole kilometres (minimum 1) so the other party's exact spot cannot be inferred.
        distance_km: m.distance_km == null ? null : Math.max(1, Math.round(Number(m.distance_km))),
        day_gap: m.day_gap,
        reasons: m.reasons,
        status: m.status,
        created_at: m.created_at,
        other_report: serialized.get(m[otherCol]),
      })),
  );
});

reportsRouter.post('/matches/:id/:action', requireAuth, async (req, res) => {
  const action = z.enum(['confirm', 'dismiss']).parse(req.params.action);
  const { data: match } = await db().from('matches').select('*').eq('id', String(req.params.id)).maybeSingle();
  if (!match) throw notFound();
  const sides = await getReportRows([match.lost_report_id, match.found_report_id]);
  if (!sides.some((s) => s.user_id === req.user!.id) && req.user!.role !== 'admin') throw forbidden();

  const status = action === 'confirm' ? 'confirmed' : 'dismissed';
  must(await db().from('matches').update({ status }).eq('id', match.id).select('id'));
  if (status === 'confirmed') {
    await db().from('reports').update({ status: 'matched' }).in('id', sides.filter((s) => s.status === 'approved').map((s) => s.id));
  }
  res.json({ id: match.id, status });
});
