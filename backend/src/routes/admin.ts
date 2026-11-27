import { Router } from 'express';
import { z } from 'zod';
import { db, must } from '../lib/supabase.js';
import { badRequest, notFound } from '../lib/errors.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { enqueueAnalysis, enqueueMatching } from '../matching/queue.js';
import { notify } from '../services/notify.js';
import { getReportRow, getReportRows, serializeReport, serializeReports, type ReportRow } from '../services/reports.js';

export const adminRouter = Router();
adminRouter.use('/admin', requireAuth, requireAdmin);

adminRouter.get('/admin/stats', async (_req, res) => {
  res.json(must(await db().rpc('admin_stats')));
});

const ReportsQuery = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'matched', 'returned', 'closed']).optional(),
  type: z.enum(['lost', 'found']).optional(),
  category: z.string().optional(),
  city: z.string().optional(),
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

adminRouter.get('/admin/reports', async (req, res) => {
  const q = ReportsQuery.parse(req.query);
  let query = db()
    .from('reports_public')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range(q.offset, q.offset + q.limit - 1);
  if (q.status) query = query.eq('status', q.status);
  if (q.type) query = query.eq('type', q.type);
  if (q.category) query = query.eq('category', q.category);
  if (q.city) query = query.ilike('city', q.city);
  if (q.q) {
    const t = q.q.replace(/[%_,()\\*]/g, ' ');
    query = query.or(`title.ilike.*${t}*,description.ilike.*${t}*`);
  }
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
  res.json({ ...(await serializeReport(row, req.user!.id, { admin: true })), ...extra, flags, matches });
});

adminRouter.post('/admin/reports/:id/review', async (req, res) => {
  const body = z
    .object({ decision: z.enum(['approve', 'reject']), reason: z.string().trim().max(300).nullish() })
    .refine((b) => b.decision === 'approve' || (b.reason && b.reason.length >= 3), { message: 'A reason is required when rejecting' })
    .parse(req.body);
  const row = await getReportRow(String(req.params.id));
  if (!row) throw notFound();

  const status = body.decision === 'approve' ? 'approved' : 'rejected';
  must(
    await db()
      .from('reports')
      .update({ status, rejection_reason: status === 'rejected' ? body.reason : null })
      .eq('id', row.id)
      .select('id'),
  );

  if (status === 'approved') {
    // If AI analysis is still running, matching will follow it; otherwise match now.
    if (row.ai_status === 'pending') enqueueAnalysis(row.id, true);
    else enqueueMatching(row.id);
  }

  await notify(row.user_id, {
    type: status === 'approved' ? 'report_approved' : 'report_rejected',
    title: status === 'approved' ? 'Your report is now published' : 'Your report was not approved',
    body: status === 'approved' ? `"${row.title}" is visible and is being matched.` : `"${row.title}": ${body.reason}`,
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

adminRouter.get('/admin/users', async (req, res) => {
  const q = z
    .object({ q: z.string().trim().max(60).optional(), blocked: z.enum(['true', 'false']).optional() })
    .parse(req.query);
  let query = db()
    .from('profiles')
    .select('id, display_name, phone, city, role, is_blocked, created_at')
    .order('created_at', { ascending: false })
    .limit(300);
  if (q.blocked) query = query.eq('is_blocked', q.blocked === 'true');
  if (q.q) {
    const t = q.q.replace(/[%_,()\\*]/g, ' ');
    query = query.or(`display_name.ilike.*${t}*,phone.ilike.*${t}*,city.ilike.*${t}*`);
  }
  const users = must(await query) as { id: string }[];
  const { data: counts } = users.length
    ? await db().from('reports').select('user_id').in('user_id', users.map((u) => u.id))
    : { data: [] as { user_id: string }[] };
  const n = new Map<string, number>();
  (counts ?? []).forEach((c) => n.set(c.user_id, (n.get(c.user_id) ?? 0) + 1));
  res.json(users.map((u) => ({ ...u, report_count: n.get(u.id) ?? 0 })));
});

adminRouter.patch('/admin/users/:id', async (req, res) => {
  const body = z.object({ is_blocked: z.boolean().optional(), role: z.enum(['user', 'admin']).optional() }).parse(req.body);
  if (String(req.params.id) === req.user!.id && (body.is_blocked || body.role === 'user')) {
    throw badRequest('You cannot block or demote yourself');
  }
  const updated = must(
    await db().from('profiles').update(body).eq('id', String(req.params.id)).select('id, display_name, role, is_blocked').single(),
  );
  // Hide all published content of a blocked user.
  if (body.is_blocked) {
    await db().from('reports').update({ status: 'rejected', rejection_reason: 'Account blocked' }).eq('user_id', String(req.params.id)).in('status', ['pending', 'approved']);
  }
  res.json(updated);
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
    await db().from('reports').update({ status: 'rejected', rejection_reason: 'Removed after a user report' }).eq('id', flag.report_id);
    await db().from('flags').update({ status: 'resolved' }).eq('report_id', flag.report_id).eq('status', 'open');
    const row = await getReportRow(flag.report_id);
    if (row) {
      await notify(row.user_id, {
        type: 'report_rejected',
        title: 'Your report was removed',
        body: `"${row.title}" was removed by an administrator after review.`,
        data: { report_id: row.id },
      });
    }
  } else {
    await db().from('flags').update({ status: 'dismissed' }).eq('id', flag.id);
  }
  res.json({ ok: true });
});

adminRouter.get('/admin/matches', async (req, res) => {
  const matches = must(await db().from('matches').select('*').order('created_at', { ascending: false }).limit(200)) as any[];
  const ids = [...new Set(matches.flatMap((m) => [m.lost_report_id, m.found_report_id]))];
  const reports = new Map((await serializeReports(await getReportRows(ids), req.user!.id, { admin: true })).map((r) => [r.id, r]));
  res.json(matches.map((m) => ({ ...m, lost: reports.get(m.lost_report_id), found: reports.get(m.found_report_id) })));
});

adminRouter.get('/admin/claims', async (_req, res) => {
  const claims = must(await db().from('claims').select('*').order('created_at', { ascending: false }).limit(200)) as any[];
  const ids = [...new Set(claims.map((c) => c.found_report_id))];
  const rows = await getReportRows(ids);
  const titles = new Map(rows.map((r) => [r.id, r.title]));
  const { data: secrets } = ids.length ? await db().from('report_secrets').select('*').in('report_id', ids) : { data: [] };
  const s = new Map((secrets ?? []).map((x: any) => [x.report_id, x.secret]));
  res.json(claims.map((c) => ({ ...c, found_title: titles.get(c.found_report_id), verification_secret: s.get(c.found_report_id) ?? null })));
});
