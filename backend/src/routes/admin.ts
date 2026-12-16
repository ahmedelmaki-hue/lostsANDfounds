import { Router } from 'express';
import { z } from 'zod';
import { db, must } from '../lib/supabase.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { requireAdmin, requireAuth, requireManager } from '../middleware/auth.js';
import { staffRow } from '../services/staff.js';
import { statsByArea } from '../lib/tripoliAreas.js';
import { userSearch } from '../lib/userSearch.js';
import { enqueueAnalysis, enqueueMatching } from '../matching/queue.js';
import { notify } from '../services/notify.js';
import { notificationText } from '../services/notificationText.js';
import { getReportRow, getReportRows, OPEN_STATUSES, serializeReport, serializeReports, type ReportRow } from '../services/reports.js';
import { acceptedRequests, closeReport, deleteBlock, rejectReport } from '../services/reportClose.js';

export const adminRouter = Router();
adminRouter.use('/admin', requireAuth, requireAdmin);

adminRouter.get('/admin/stats', async (_req, res) => {
  const stats = must(await db().rpc('admin_stats')) as Record<string, unknown>;
  // Reported accounts (migration 0009; 0 before it has run).
  const { count } = await db().from('user_reports').select('id', { count: 'exact', head: true }).eq('status', 'open');
  // The service covers Tripoli only, so reports are broken down by area of the city
  // (nearest area to the report's map point) instead of by city.
  // Read in pages: Supabase returns at most 1000 rows per request.
  const points: { type: string; lat: number | null; lng: number | null }[] = [];
  for (let from = 0; ; from += 1000) {
    const page = must(await db().from('reports_public').select('type, lat, lng').order('id').range(from, from + 999)) as typeof points;
    points.push(...page);
    if (page.length < 1000) break;
  }
  // Possible duplicates waiting for a decision (migration 0012; 0 before it has run).
  const dup = await db().from('duplicate_candidates').select('id', { count: 'exact', head: true }).eq('status', 'open');
  res.json({ ...stats, open_user_reports: count ?? 0, open_duplicates: dup.error ? 0 : (dup.count ?? 0), by_area: statsByArea(points) });
});

const ReportsQuery = z.object({
  // "active" = reports still in play (pending review, published, matched); used by the dashboard map.
  status: z.enum(['active', 'pending', 'approved', 'rejected', 'matched', 'returned', 'closed']).optional(),
  type: z.enum(['lost', 'found']).optional(),
  category: z.string().optional(),
  city: z.string().optional(),
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

/** The words typed in the report search, as a filter on the title and description. */
function reportSearchFilter(q: string) {
  const t = q.replace(/[%_,()\\*]/g, ' ');
  return `title.ilike.*${t}*,description.ilike.*${t}*`;
}

/**
 * How many reports each filter of the reports page lists. The page asks every few seconds, so
 * only two short columns are read. `newest` changes when a report arrives even if one left.
 */
adminRouter.get('/admin/reports/counts', async (req, res) => {
  const { q } = z.object({ q: z.string().trim().max(100).optional() }).parse(req.query);
  const counts: Record<string, Record<string, number>> = { lost: {}, found: {} };
  let newest = '';
  // Read in pages: Supabase returns at most 1000 rows per request.
  for (let from = 0; ; from += 1000) {
    let query = db().from('reports_public').select('id, type, status, created_at').order('id').range(from, from + 999);
    if (q) query = query.or(reportSearchFilter(q));
    const page = must(await query) as { type: string; status: string; created_at: string }[];
    for (const r of page) {
      counts[r.type][r.status] = (counts[r.type][r.status] ?? 0) + 1;
      if (r.created_at > newest) newest = r.created_at;
    }
    if (page.length < 1000) break;
  }
  res.json({ counts, newest });
});

adminRouter.get('/admin/reports', async (req, res) => {
  const q = ReportsQuery.parse(req.query);
  let query = db()
    .from('reports_public')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(q.offset, q.offset + q.limit - 1);
  if (q.status === 'active') query = query.in('status', ['pending', 'approved', 'matched']);
  else if (q.status) query = query.eq('status', q.status);
  if (q.type) query = query.eq('type', q.type);
  if (q.category) query = query.eq('category', q.category);
  if (q.city) query = query.ilike('city', q.city);
  if (q.q) query = query.or(reportSearchFilter(q.q));
  const { data, error, count } = await query;
  if (error) throw new Error(error.message);
  const rows = data as ReportRow[];

  // Attach flag counts so suspicious content stands out.
  const { data: flags } = rows.length
    ? await db().from('flags').select('report_id').in('report_id', rows.map((r) => r.id)).eq('status', 'open')
    : { data: [] as { report_id: string }[] };
  const flagCount = new Map<string, number>();
  (flags ?? []).forEach((f) => flagCount.set(f.report_id, (flagCount.get(f.report_id) ?? 0) + 1));

  const items = await serializeReports(rows, req.user!.id, { admin: true });
  res.json({ items: items.map((it) => ({ ...it, open_flags: flagCount.get(it.id) ?? 0 })), total: count ?? 0 });
});

adminRouter.get('/admin/reports/:id', async (req, res) => {
  const row = await getReportRow(String(req.params.id));
  if (!row) throw notFound();
  const { data: extra } = await db().from('reports').select('rejection_reason, ai_error').eq('id', row.id).single();
  const { data: flags } = await db().from('flags').select('*').eq('report_id', row.id).order('created_at', { ascending: false });
  const { data: matches } = await db()
    .from('matches')
    .select('*')
    .or(`lost_report_id.eq.${row.id},found_report_id.eq.${row.id}`)
    .order('score', { ascending: false });
  // The report on the other side of each match, so that the reviewer sees what the score is about.
  const otherId = (m: { lost_report_id: string; found_report_id: string }) => (m.lost_report_id === row.id ? m.found_report_id : m.lost_report_id);
  const others = await serializeReports(await getReportRows((matches ?? []).map(otherId)), req.user!.id, { admin: true });
  const byId = new Map(others.map((o) => [o.id, o]));
  res.json({
    ...(await serializeReport(row, req.user!.id, { admin: true })),
    ...extra,
    // What the review buttons may offer (the server checks again).
    delete_block: await deleteBlock(row),
    open_chats: (await acceptedRequests(row.id)).length,
    flags,
    matches: (matches ?? []).map((m) => ({ ...m, other: byId.get(otherId(m)) ?? null })),
  });
});

adminRouter.post('/admin/reports/:id/review', async (req, res) => {
  const body = z
    .object({ decision: z.enum(['approve', 'reject']), reason: z.string().trim().max(300).nullish() })
    .refine((b) => b.decision === 'approve' || (b.reason && b.reason.length >= 3), { message: 'A reason is required when rejecting' })
    .parse(req.body);
  const row = await getReportRow(String(req.params.id));
  if (!row) throw notFound();

  const status = body.decision === 'approve' ? 'approved' : 'rejected';
  if (status === 'rejected') await rejectReport(row, body.reason!);
  else {
    // Only what waits for a decision or was turned down: a closed or returned report would
    // come back as if the item were still missing.
    const open = ['pending', 'rejected'];
    const changed = must(await db().from('reports').update({ status, rejection_reason: null }).eq('id', row.id).in('status', open).select('id')) as { id: string }[];
    if (!changed.length) throw conflict('Only a pending or rejected report can be approved.');
  }

  if (status === 'approved') {
    // If AI analysis is still running, matching will follow it; otherwise match now.
    if (row.ai_status === 'pending') enqueueAnalysis(row.id, true);
    else enqueueMatching(row.id);
  }

  await notify(row.user_id, {
    type: status === 'approved' ? 'report_approved' : 'report_rejected',
    text:
      status === 'approved'
        ? notificationText.reportApproved({ title: row.title })
        : notificationText.reportRejected({ title: row.title, reason: body.reason ?? '' }),
    data: { report_id: row.id },
  });
  res.json({ id: row.id, status });
});

adminRouter.post('/admin/reports/:id/rematch', async (req, res) => {
  const row = await getReportRow(String(req.params.id));
  if (!row) throw notFound();
  enqueueAnalysis(row.id, ['approved', 'matched'].includes(row.status));
  res.json({ ok: true });
});

adminRouter.get('/admin/users', requireManager, async (req, res) => {
  const q = z
    .object({ q: z.string().trim().max(200).optional(), blocked: z.enum(['true', 'false']).optional(), role: z.enum(['user', 'admin']).optional() })
    .parse(req.query);
  const search = userSearch(q.q ?? '');
  if (search.kind === 'nothing') {
    res.json([]); // only signs were typed: not a reason to list everyone
    return;
  }
  let query = db()
    .from('profiles')
    .select('id, display_name, phone, city, role, is_blocked, created_at')
    .order('created_at', { ascending: false })
    .limit(300);
  if (q.blocked) query = query.eq('is_blocked', q.blocked === 'true');
  if (q.role) query = query.eq('role', q.role);
  if (search.kind === 'name') for (const p of search.patterns) query = query.filter('display_name', 'imatch', p);
  // Some people put digits in their name ("Ali 2"), so a number is looked up there too.
  if (search.kind === 'phone') query = query.or(`phone.ilike.*${search.digits}*,display_name.ilike.*${search.digits}*`);
  const users = must(await query) as { id: string }[];
  const { data: counts } = users.length
    ? await db().from('reports').select('user_id').in('user_id', users.map((u) => u.id))
    : { data: [] as { user_id: string }[] };
  const n = new Map<string, number>();
  (counts ?? []).forEach((c) => n.set(c.user_id, (n.get(c.user_id) ?? 0) + 1));
  // Staff: the username and level (none before migration 0015).
  const { data: staff } = users.length ? await db().from('staff_accounts').select('id, username, level, must_change_password').in('id', users.map((u) => u.id)) : { data: [] };
  const byId = new Map((staff ?? []).map((s) => [s.id as string, { username: s.username, level: s.level, must_change_password: s.must_change_password }]));
  res.json(users.map((u) => ({ ...u, report_count: n.get(u.id) ?? 0, staff: byId.get(u.id) ?? null })));
});

adminRouter.patch('/admin/users/:id', requireManager, async (req, res) => {
  // Staff is added with a username (routes/staff.ts): an app account has no password to sign in with.
  const body = z.object({ is_blocked: z.boolean().optional(), role: z.literal('user').optional() }).parse(req.body);
  if (String(req.params.id) === req.user!.id && (body.is_blocked || body.role === 'user')) {
    throw badRequest('You cannot block or demote yourself');
  }
  const staff = await staffRow(String(req.params.id)).catch(() => null);
  if (staff?.level === 'manager') throw conflict('A manager can only be changed with the script.');
  if (staff && body.role === 'user') throw conflict('Remove this account from the staff instead.');
  const updated = must(
    await db().from('profiles').update(body).eq('id', String(req.params.id)).select('id, display_name, role, is_blocked').single(),
  );
  if (body.is_blocked) await hideContentOf(String(req.params.id));
  res.json(updated);
});

/** Hide all published content of a blocked user. */
async function hideContentOf(userId: string) {
  const rows = must(await db().from('reports_public').select('*').eq('user_id', userId).in('status', ['pending', 'approved'])) as ReportRow[];
  for (const row of rows) await rejectReport(row, 'Account blocked');
}

// ---------------------------------------------------------------------------
// Reported accounts (migration 0009). Chats are private: the messages are
// returned only when the reporter chose to attach the chat to the report.
// ---------------------------------------------------------------------------
adminRouter.get('/admin/user-reports', async (req, res) => {
  const status = z.enum(['open', 'resolved', 'dismissed']).default('open').parse(req.query.status);
  const { data, error } = await db().from('user_reports').select('*').eq('status', status).order('created_at', { ascending: false }).limit(200);
  if (error) {
    // Before migration 0009 the table does not exist: show an empty list.
    res.json([]);
    return;
  }
  const rows = data as any[];
  const people = [...new Set(rows.flatMap((r) => [r.reported_id, r.reporter_id]))];
  const { data: profiles } = people.length
    ? await db().from('profiles').select('id, display_name, phone, is_blocked').in('id', people)
    : { data: [] as any[] };
  const byId = new Map((profiles ?? []).map((p: any) => [p.id, p]));

  // How many open reports each reported account has (several people reporting the same account matters).
  const reported = [...new Set(rows.map((r) => r.reported_id))];
  const { data: open } = reported.length
    ? await db().from('user_reports').select('reported_id').eq('status', 'open').in('reported_id', reported)
    : { data: [] as any[] };
  const openCount = new Map<string, number>();
  (open ?? []).forEach((o: any) => openCount.set(o.reported_id, (openCount.get(o.reported_id) ?? 0) + 1));

  const out = await Promise.all(
    rows.map(async (r) => {
      let messages: { sender: 'reported' | 'reporter'; body: string; created_at: string }[] | null = null;
      if (r.include_chat && r.conversation_id) {
        const { data: msgs } = await db()
          .from('messages')
          .select('sender_id, body, created_at')
          .eq('conversation_id', r.conversation_id)
          .order('created_at', { ascending: true })
          .limit(200);
        messages = (msgs ?? []).map((m: any) => ({ sender: m.sender_id === r.reported_id ? 'reported' : 'reporter', body: m.body, created_at: m.created_at }));
      }
      const who = (id: string) => ({ id, display_name: byId.get(id)?.display_name ?? 'User', phone: byId.get(id)?.phone ?? null, is_blocked: !!byId.get(id)?.is_blocked });
      return {
        id: r.id,
        reason: r.reason,
        details: r.details,
        status: r.status,
        created_at: r.created_at,
        include_chat: r.include_chat,
        reported: { ...who(r.reported_id), open_reports: openCount.get(r.reported_id) ?? 0 },
        reporter: who(r.reporter_id),
        messages,
      };
    }),
  );
  res.json(out);
});

adminRouter.post('/admin/user-reports/:id', async (req, res) => {
  const body = z.object({ action: z.enum(['dismiss', 'block']) }).parse(req.body);
  const { data: report } = await db().from('user_reports').select('*').eq('id', String(req.params.id)).maybeSingle();
  if (!report) throw notFound();
  if (body.action === 'block') {
    if (req.user!.staff!.level !== 'manager') throw forbidden('Only a manager can do this.');
    if ((await staffRow(report.reported_id).catch(() => null))?.level === 'manager') throw conflict('A manager can only be changed with the script.');
    if (report.reported_id === req.user!.id) throw badRequest('You cannot block or demote yourself');
    must(await db().from('profiles').update({ is_blocked: true }).eq('id', report.reported_id).select('id'));
    await hideContentOf(report.reported_id);
    // Every open report about this account is settled by the block.
    await db().from('user_reports').update({ status: 'resolved' }).eq('reported_id', report.reported_id).eq('status', 'open');
  } else {
    await db().from('user_reports').update({ status: 'dismissed' }).eq('id', report.id);
  }
  res.json({ ok: true });
});

adminRouter.get('/admin/flags', async (req, res) => {
  const status = z.enum(['open', 'resolved', 'dismissed']).default('open').parse(req.query.status);
  const flags = must(await db().from('flags').select('*').eq('status', status).order('created_at', { ascending: false }).limit(200)) as any[];
  const reports = new Map(
    (await serializeReports(await getReportRows([...new Set(flags.map((f) => f.report_id))]), req.user!.id, { admin: true })).map((r) => [r.id, r]),
  );
  res.json(flags.map((f) => ({ ...f, report: reports.get(f.report_id) ?? null })));
});

adminRouter.post('/admin/flags/:id', async (req, res) => {
  const body = z.object({ action: z.enum(['dismiss', 'remove_report']) }).parse(req.body);
  const { data: flag } = await db().from('flags').select('*').eq('id', String(req.params.id)).maybeSingle();
  if (!flag) throw notFound();
  if (body.action === 'remove_report') {
    const row = await getReportRow(flag.report_id);
    if (row) await rejectReport(row, 'Removed after a user report');
    await db().from('flags').update({ status: 'resolved' }).eq('report_id', flag.report_id).eq('status', 'open');
    if (row) {
      await notify(row.user_id, {
        type: 'report_rejected',
        text: notificationText.reportRemoved({ title: row.title }),
        data: { report_id: row.id },
      });
    }
  } else {
    await db().from('flags').update({ status: 'dismissed' }).eq('id', flag.id);
  }
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Possible duplicates: two people reported the same item (services/duplicates.ts).
// The administrator closes one of them as a duplicate, or dismisses the pair.
// ---------------------------------------------------------------------------

adminRouter.get('/admin/duplicates', async (req, res) => {
  const status = z.enum(['open', 'confirmed', 'dismissed']).default('open').parse(req.query.status);
  const { data, error } = await db().from('duplicate_candidates').select('*').eq('status', status).order('created_at', { ascending: false }).limit(200);
  if (error) {
    res.json([]); // before migration 0012
    return;
  }
  const rows = data as any[];
  const ids = [...new Set(rows.flatMap((d) => [d.report_id, d.other_report_id]))];
  const reports = new Map((await serializeReports(await getReportRows(ids), req.user!.id, { admin: true })).map((r) => [r.id, r]));
  // Whether a report has an accepted request (an open chat): that one should be kept.
  const { data: active } = ids.length
    ? await db().from('claims').select('report_id, requester_report_id').eq('status', 'approved').or(`report_id.in.(${ids.join(',')}),requester_report_id.in.(${ids.join(',')})`)
    : { data: [] };
  const busy = new Set((active ?? []).flatMap((c: any) => [c.report_id, c.requester_report_id]).filter(Boolean));
  const view = (id: string) => (reports.get(id) ? { ...reports.get(id), has_accepted_request: busy.has(id) } : null);
  res.json(rows.map((d) => ({ ...d, score: Number(d.score), ai_confidence: d.ai_confidence == null ? null : Number(d.ai_confidence), report: view(d.report_id), other_report: view(d.other_report_id) })));
});

adminRouter.post('/admin/duplicates/:id', async (req, res) => {
  const body = z
    .object({ action: z.enum(['confirm', 'dismiss']), close_report_id: z.string().uuid().optional() })
    .refine((b) => b.action === 'dismiss' || b.close_report_id, { message: 'close_report_id is required to confirm' })
    .parse(req.body);
  const { data: d } = await db().from('duplicate_candidates').select('*').eq('id', String(req.params.id)).maybeSingle();
  if (!d) throw notFound();
  if (d.status !== 'open') throw conflict(`Already ${d.status}`);

  if (body.action === 'dismiss') {
    await db().from('duplicate_candidates').update({ status: 'dismissed', decided_by: req.user!.id, decided_at: new Date().toISOString() }).eq('id', d.id);
    res.json({ ok: true });
    return;
  }

  const closeId = body.close_report_id!;
  if (![d.report_id, d.other_report_id].includes(closeId)) throw badRequest('The report to close must be one of the pair');
  const row = await getReportRow(closeId);
  if (!row) throw notFound('Report not found');
  if (!OPEN_STATUSES.includes(row.status)) throw conflict('This report is no longer open');
  // An accepted request means a chat the other person relies on: keep that report, close the other.
  if ((await acceptedRequests(row.id)).length) throw conflict('This report has an accepted request. Close the other report instead.');

  await closeReport(row, 'duplicate');
  await db()
    .from('duplicate_candidates')
    .update({ status: 'confirmed', closed_report_id: row.id, decided_by: req.user!.id, decided_at: new Date().toISOString() })
    .eq('id', d.id);
  // Other open pairs with the closed report are settled by this decision.
  await db()
    .from('duplicate_candidates')
    .update({ status: 'dismissed', decided_by: req.user!.id, decided_at: new Date().toISOString() })
    .eq('status', 'open')
    .or(`report_id.eq.${row.id},other_report_id.eq.${row.id}`);
  await notify(row.user_id, { type: 'status', text: notificationText.closedAsDuplicate({ title: row.title }), data: { report_id: row.id } });
  res.json({ ok: true });
});

adminRouter.get('/admin/matches', async (req, res) => {
  const matches = must(await db().from('matches').select('*').order('created_at', { ascending: false }).limit(200)) as any[];
  const ids = [...new Set(matches.flatMap((m) => [m.lost_report_id, m.found_report_id]))];
  const reports = new Map((await serializeReports(await getReportRows(ids), req.user!.id, { admin: true })).map((r) => [r.id, r]));
  res.json(matches.map((m) => ({ ...m, lost: reports.get(m.lost_report_id), found: reports.get(m.found_report_id) })));
});

/**
 * Contact requests for oversight only: who, about which report, when, and the status.
 * The request message, the decision note and the finder's verification detail are
 * private to the two parties and are deliberately NOT returned here.
 */
adminRouter.get('/admin/claims', async (_req, res) => {
  const claims = must(
    await db().from('claims').select('id, report_id, requester_id, status, created_at, updated_at').order('created_at', { ascending: false }).limit(200),
  ) as { id: string; report_id: string; requester_id: string; status: string; created_at: string; updated_at: string }[];
  const rows = await getReportRows([...new Set(claims.map((c) => c.report_id))]);
  const reports = new Map(rows.map((r) => [r.id, r]));
  const userIds = [...new Set([...claims.map((c) => c.requester_id), ...rows.map((r) => r.user_id)])];
  const { data: profiles } = userIds.length ? await db().from('profiles').select('id, display_name').in('id', userIds) : { data: [] };
  const names = new Map((profiles ?? []).map((p: any) => [p.id, p.display_name as string | null]));
  res.json(
    claims.map((c) => {
      const r = reports.get(c.report_id);
      return {
        id: c.id,
        status: c.status,
        created_at: c.created_at,
        updated_at: c.updated_at,
        report: r ? { id: r.id, title: r.title, type: r.type } : null,
        requester: { id: c.requester_id, display_name: names.get(c.requester_id) ?? 'User' },
        owner: r ? { id: r.user_id, display_name: names.get(r.user_id) ?? 'User' } : null,
      };
    }),
  );
});
