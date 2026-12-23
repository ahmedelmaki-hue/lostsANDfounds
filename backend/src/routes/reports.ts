import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config.js';
import { db, must, photosExist } from '../lib/supabase.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { requireAuth, requireNotBlocked } from '../middleware/auth.js';
import { enqueueAnalysis, enqueueMatching } from '../matching/queue.js';
import { notify } from '../services/notify.js';
import { notificationText } from '../services/notificationText.js';
import { contactStates } from '../services/contactLimits.js';
import { acceptedRequests, closeReport, deleteBlock, endPendingRequests } from '../services/reportClose.js';
import { similarOwnReports } from '../services/duplicates.js';
import { removePhotoFiles } from '../services/photoCleanup.js';
import { reopenHandledReport } from '../services/reportAgain.js';
import { getReportRow, getReportRows, OPEN_STATUSES, PUBLIC_STATUSES, serializeReport, serializeReports, type ReportRow } from '../services/reports.js';
import { isNoPhotoCategory, isOwnPhoto, maskLongNumbers } from '../lib/privacy.js';
import { publicMatch } from '../matching/publicMatch.js';
import { SHOW_THRESHOLD } from '../matching/weightedScore.js';
import { inServiceArea, SERVICE_CITY } from '../lib/serviceArea.js';
import { searchTerms } from '../lib/dialect.js';
import { recordAction } from '../services/staffLog.js';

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
    .order('id') // the same order on every page
    .range(q.offset, q.offset + q.limit - 1);
  if (q.type) query = query.eq('type', q.type);
  if (q.category) query = query.eq('category', q.category);
  if (q.city) query = query.ilike('city', escapeLike(q.city));
  if (q.from) query = query.gte('event_date', q.from);
  if (q.to) query = query.lte('event_date', q.to);
  if (q.q) {
    // The words typed and the ones of the same meaning in Libyan and standard Arabic ("بزطام" also finds "محفظة").
    // Descriptions of FOUND reports are private, so keyword search must not match them —
    // otherwise searching "bank card" would reveal which found wallet mentions one.
    const terms = searchTerms(q.q).map(escapeLike).map((t) => t.trim()).filter(Boolean);
    query = query.or(terms.flatMap((t) => [`title.ilike.*${t}*`, `brand.ilike.*${t}*`, `and(type.eq.lost,description.ilike.*${t}*)`]).join(','));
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
  const isAdmin = !!req.user!.staff && !req.user!.staff.mustChange;
  if (!row || (!PUBLIC_STATUSES.includes(row.status) && !isOwner && !isAdmin)) throw notFound('Report not found');

  const out: Record<string, unknown> = await serializeReport(row, req.user!.id, { admin: isAdmin });
  // Whether the visitor may send a contact request, so the app can lock the button and say why.
  if (!isOwner) out.my_request = (await contactStates([row.id], req.user!.id)).get(row.id);
  // The visitor's own report that matches this one, as they see it on their own report page.
  if (!isOwner && !isAdmin) out.my_match = await visitorMatch(row, req.user!.id);
  if (isOwner) {
    const { data } = await db().from('report_secrets').select('secret').eq('report_id', row.id).maybeSingle();
    out.secret = data?.secret ?? null;
    const { data: r } = await db().from('reports').select('rejection_reason').eq('id', row.id).single();
    out.rejection_reason = r?.rejection_reason ?? null;
    if (row.status === 'closed') {
      // Why it was closed: a report an administrator closed as a duplicate cannot be reopened (migration 0010).
      const { data: c } = await db().from('reports').select('close_reason').eq('id', row.id).maybeSingle();
      out.close_reason = c?.close_reason ?? null;
    }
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

/**
 * Before publishing: the person's own open reports that look like the one being written
 * (same type, compatible category, near in date and place). The app asks whether it is
 * the same item; the person decides.
 */
const SimilarDraft = z.object({
  type: z.enum(['lost', 'found']),
  title: z.string().trim().max(120).default(''),
  description: z.string().trim().max(2000).default(''),
  category: z.string().min(1).max(40),
  color: z.string().max(40).nullish(),
  brand: z.string().max(60).nullish(),
  event_date: dateStr,
  lat: z.number().min(-90).max(90).nullish(),
  lng: z.number().min(-180).max(180).nullish(),
});

reportsRouter.post('/reports/similar-mine', requireAuth, async (req, res) => {
  const d = SimilarDraft.parse(req.body);
  const rows = await similarOwnReports(req.user!.id, { ...d, color: d.color ?? null, brand: d.brand ?? null, lat: d.lat ?? null, lng: d.lng ?? null });
  res.json(await serializeReports(rows, req.user!.id));
});

reportsRouter.post('/reports', requireAuth, requireNotBlocked, async (req, res) => {
  const body = CreateReport.parse(req.body);
  const uid = req.user!.id;

  // Photos must have been uploaded by this user into their own folder.
  if (body.photos.some((p) => !isOwnPhoto(uid, p))) throw badRequest('Invalid photo path');
  // Official documents and cash are never photographed: a fake "found passport" photo is a
  // phishing lure, a real one exposes personal data, and a photo of cash reveals the amount
  // (the owner's proof). They are described in words only.
  if (isNoPhotoCategory(body.category) && body.photos.length) throw badRequest('Photos are not allowed for documents or cash. Describe the item in words.');

  const { data: cat } = await db().from('categories').select('slug').eq('slug', body.category).maybeSingle();
  if (!cat) throw badRequest('Unknown category');

  if (body.lat != null && body.lng != null && !inServiceArea({ lat: body.lat, lng: body.lng })) {
    throw badRequest('The service currently covers Tripoli only. Choose a location in Tripoli.');
  }

  // A name without a file could be filled in after the review, with any picture.
  if (!(await photosExist(body.photos))) throw badRequest('A photo was not uploaded. Choose it again.');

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
        // Every text others read goes through the mask: a number in the brand is a number in public.
        color: body.color ? maskLongNumbers(body.color) : null,
        brand: body.brand ? maskLongNumbers(body.brand) : null,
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

/** A report with a chat, a returned or a closed one stays as it was. */
const EDITABLE_STATUSES = ['pending', 'approved', 'rejected'];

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

  const { secret, status, ...text } = body;
  const wanted = {
    ...(text.title !== undefined && { title: maskLongNumbers(text.title) }),
    ...(text.description !== undefined && { description: maskLongNumbers(text.description) }),
    ...(text.color !== undefined && { color: text.color ? maskLongNumbers(text.color) : null }),
    ...(text.brand !== undefined && { brand: text.brand ? maskLongNumbers(text.brand) : null }),
  };
  const changed = Object.fromEntries(Object.entries(wanted).filter(([k, v]) => v !== row[k as keyof ReportRow]));

  if (Object.keys(changed).length) {
    if (status === 'closed' || !EDITABLE_STATUSES.includes(row.status)) {
      throw conflict(row.status === 'matched' ? 'This report has an accepted request, so it can no longer be edited.' : 'This report can no longer be edited.');
    }
    // What people read is what a moderator approved: new words are reviewed again.
    const next = row.status === 'approved' && !env().AUTO_APPROVE_REPORTS ? 'pending' : row.status;
    // Only while the status is the one just read: it may have been approved or accepted meanwhile.
    const saved = must(
      await db().from('reports').update({ ...changed, status: next, ai_status: 'pending' }).eq('id', row.id).eq('status', row.status).select('id'),
    ) as { id: string }[];
    if (!saved.length) throw conflict('This report changed a moment ago. Open it again.');
    enqueueAnalysis(row.id, next === 'approved');
  }
  if (secret) await db().from('report_secrets').upsert({ report_id: row.id, secret });
  // Older apps close a report with PATCH { status: 'closed' }.
  if (status === 'closed') await closeReport(row, null);

  res.json(await serializeReport((await getReportRow(row.id))!, req.user!.id));
});

// ---------------------------------------------------------------------------
// Closing, reopening and deleting (migration 0010).
// Deleting a report also deletes its requests and chats (foreign keys cascade),
// including the OTHER person's chat. So an owner may delete a report only while
// no request on it was accepted; otherwise they close it, which keeps the chat.
// Administrators follow the same rule; they can reject (hide) the report instead.
// ---------------------------------------------------------------------------

const CloseReport = z.object({ reason: z.enum(['found_myself', 'returned_outside', 'not_needed']).nullish() });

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
  const { data: prev } = await db().from('reports').select('closed_from, close_reason').eq('id', row.id).maybeSingle();
  // Closed by an administrator as a duplicate of another report of the same item.
  if (prev?.close_reason === 'duplicate') throw conflict('This report was closed as a duplicate of another report of the same item. It cannot be reopened.');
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
  // Deleting cannot be undone, so among the staff it is for managers.
  const isAdmin = req.user!.staff?.level === 'manager' && !req.user!.staff.mustChange;
  if (row.user_id !== req.user!.id && !isAdmin) throw forbidden();
  if (!isAdmin) {
    // A blocked account, or a report someone flagged: deleting it would also delete the flags, and
    // the administrators would find nothing. The owner can close it instead, which keeps the record.
    if (req.user!.isBlocked) throw forbidden('Your account has been blocked by an administrator');
    const { count: flags } = await db().from('flags').select('id', { count: 'exact', head: true }).eq('report_id', row.id).eq('status', 'open');
    if (flags) throw conflict('This report was flagged and the administrators are looking at it. It cannot be deleted now; you can close it.');
  }

  // The same rules for everyone: an administrator can hide any report by rejecting it.
  const block = await deleteBlock(row);
  if (block === 'returned') throw conflict('A returned item stays on record and cannot be deleted.');
  if (block === 'chat') {
    throw conflict(
      isAdmin
        ? 'This report has a chat on record and cannot be deleted. Reject it instead: that hides it.'
        : 'This report has an accepted request and a chat. Close it instead of deleting it.',
    );
  }
  await endPendingRequests(row, row.user_id === req.user!.id ? 'deleted' : 'removed');

  must(await db().from('reports').delete().eq('id', row.id).select('id'));
  if (isAdmin && row.user_id !== req.user!.id) await recordAction(req.user, 'report_deleted', { reportId: row.id, subject: row.title });
  await removePhotoFiles(row.photos);
  res.status(204).end();
});

reportsRouter.post('/reports/:id/flag', requireAuth, requireNotBlocked, async (req, res) => {
  const { reason } = z.object({ reason: z.string().trim().min(3).max(500) }).parse(req.body);
  const row = await getReportRow(String(req.params.id));
  if (!row) throw notFound();
  const { error } = await db().from('flags').insert({ report_id: row.id, reporter_id: req.user!.id, reason });
  if (error?.code === '23505') {
    // Reported before: again only once the administrators have handled the earlier report.
    if (!(await reopenHandledReport('flags', { report_id: row.id, reporter_id: req.user!.id }, { reason }))) throw conflict('You already reported this post');
  } else if (error) throw new Error(error.message);
  res.status(201).json({ ok: true });
});

// ---------------------------------------------------------------------------
// Matches
// ---------------------------------------------------------------------------

/**
 * The best match between someone else's open report and one of the visitor's own open reports of
 * the other type: the same score, reasons and rounded distance their own report page shows, so it
 * tells nothing new about the other report. Null when there is none, or the visitor said "not mine".
 */
async function visitorMatch(row: ReportRow, uid: string) {
  if (!OPEN_STATUSES.includes(row.status)) return null;
  const mineType = row.type === 'lost' ? 'found' : 'lost';
  const mine = must(await db().from('reports_public').select('*').eq('user_id', uid).eq('type', mineType).in('status', OPEN_STATUSES)) as ReportRow[];
  if (!mine.length) return null;
  const rowCol = row.type === 'lost' ? 'lost_report_id' : 'found_report_id';
  const mineCol = row.type === 'lost' ? 'found_report_id' : 'lost_report_id';
  const dismissed = mineType === 'lost' ? 'lost_dismissed' : 'found_dismissed';
  const matches = must(
    await db().from('matches').select('*').eq(rowCol, row.id).in(mineCol, mine.map((r) => r.id)).neq('status', 'dismissed'),
  ) as Record<string, any>[];
  const best = matches
    .filter((m) => !m[dismissed])
    .map((m) => {
      const own = mine.find((r) => r.id === m[mineCol])!;
      return { m, own, shown: publicMatch(m as Parameters<typeof publicMatch>[0], own, row, env().MATCH_MAX_KM) };
    })
    .filter((x) => x.shown.score >= SHOW_THRESHOLD)
    .sort((a, b) => b.shown.score - a.shown.score)[0];
  if (!best) return null;
  return { id: best.m.id, ...best.shown, day_gap: best.m.day_gap, my_report: { id: best.own.id, title: best.own.title, type: best.own.type } };
}

reportsRouter.get('/reports/:id/matches', requireAuth, async (req, res) => {
  const row = await getReportRow(String(req.params.id));
  if (!row) throw notFound();
  if (row.user_id !== req.user!.id && !(req.user!.staff && !req.user!.staff.mustChange)) throw forbidden();

  const col = row.type === 'lost' ? 'lost_report_id' : 'found_report_id';
  const otherCol = row.type === 'lost' ? 'found_report_id' : 'lost_report_id';
  const matches = must<Record<string, any>[]>(
    await db().from('matches').select('*').eq(col, row.id).neq('status', 'dismissed').order('score', { ascending: false }),
  )
    // What the owner of this report dismissed (migration 0017). The other side's answer does not hide it here.
    .filter((m: Record<string, any>) => !m[row.type === 'lost' ? 'lost_dismissed' : 'found_dismissed']) as Record<string, any>[];

  const others = await getReportRows(matches.map((m) => m[otherCol]));
  // A report already handed over is no longer a candidate for anyone else.
  const visible = others.filter((o) => OPEN_STATUSES.includes(o.status));
  const states = await contactStates(visible.map((r) => r.id), req.user!.id);
  const serialized = new Map((await serializeReports(visible, req.user!.id)).map((r) => [r.id, { ...r, my_request: states.get(r.id) }]));
  const hidden = new Map(visible.map((r) => [r.id, r]));
  res.json(
    matches
      .filter((m) => serialized.has(m[otherCol]))
      .map((m) => ({
        id: m.id,
        // Score, reasons and distance as this person may see them: the other place stays hidden.
        ...publicMatch(m as Parameters<typeof publicMatch>[0], row, hidden.get(m[otherCol])!, env().MATCH_MAX_KM),
        day_gap: m.day_gap,
        status: m.status,
        created_at: m.created_at,
        other_report: serialized.get(m[otherCol]),
      }))
      .sort((a, b) => b.score - a.score),
  );
});

/**
 * "Not mine": hides the match for the person who pressed it. The other side still sees it and may
 * send a request; only when both said no is the match over. There is no way to confirm a match
 * alone: a contact request and the handover do that (services/handover.ts).
 */
reportsRouter.post('/matches/:id/dismiss', requireAuth, async (req, res) => {
  const { data: match } = await db().from('matches').select('*').eq('id', String(req.params.id)).maybeSingle();
  if (!match) throw notFound();
  const sides = await getReportRows([match.lost_report_id, match.found_report_id]);
  const own = sides.find((s) => s.user_id === req.user!.id);
  if (!own) throw forbidden();

  const mine = own.type === 'lost' ? 'lost_dismissed' : 'found_dismissed';
  const theirs = own.type === 'lost' ? 'found_dismissed' : 'lost_dismissed';
  const over = match.status === 'suggested' && match[theirs];
  must(
    await db()
      .from('matches')
      .update({ [mine]: true, ...(over ? { status: 'dismissed' } : {}) })
      .eq('id', match.id)
      .select('id'),
  );
  res.json({ id: match.id, status: 'dismissed' });
});
