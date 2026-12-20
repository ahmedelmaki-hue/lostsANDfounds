import { Router } from 'express';
import { z } from 'zod';
import { db, must } from '../lib/supabase.js';
import { badRequest } from '../lib/errors.js';
import { displayNameProblem } from '../lib/privacy.js';
import { requireAuth, requireNotBlocked } from '../middleware/auth.js';
import { countUnreadConversations } from './conversations.js';

export const meRouter = Router();

meRouter.get('/me', requireAuth, async (req, res) => {
  const profile = must<Record<string, unknown>>(
    await db().from('profiles').select('id, display_name, phone, city, role, is_blocked, created_at').eq('id', req.user!.id).single(),
  );
  const { count } = await db()
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', req.user!.id)
    .is('read_at', null);
  const staff = req.user!.staff;
  res.json({
    ...profile,
    // Rights in the dashboard (null for everyone else).
    staff: staff && { level: staff.level, username: staff.username, must_change_password: staff.mustChange, last_sign_in_at: req.user!.lastSignInAt },
    unread_notifications: count ?? 0, unread_conversations: await countUnreadConversations(req.user!.id),
  });
});

meRouter.patch('/me', requireAuth, requireNotBlocked, async (req, res) => {
  const body = z
    .object({ display_name: z.string().trim().min(2).max(40).optional(), city: z.string().trim().max(60).nullish() })
    .parse(req.body);
  const problem = body.display_name ? displayNameProblem(body.display_name) : null;
  if (problem) throw badRequest(problem);
  res.json(
    must(await db().from('profiles').update(body).eq('id', req.user!.id).select('id, display_name, phone, city, role').single()),
  );
});

meRouter.post('/me/fcm-token', requireAuth, async (req, res) => {
  const { token } = z.object({ token: z.string().min(10).max(4096).nullable() }).parse(req.body);
  // A device token belongs to one account at a time.
  if (token) await db().from('profiles').update({ fcm_token: null }).eq('fcm_token', token).neq('id', req.user!.id);
  await db().from('profiles').update({ fcm_token: token }).eq('id', req.user!.id);
  res.json({ ok: true });
});

meRouter.get('/notifications', requireAuth, async (req, res) => {
  res.json(
    must(
      await db().from('notifications').select('*').eq('user_id', req.user!.id).order('created_at', { ascending: false }).limit(100),
    ),
  );
});

meRouter.post('/notifications/read-all', requireAuth, async (req, res) => {
  await db().from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', req.user!.id).is('read_at', null);
  res.json({ ok: true });
});

meRouter.post('/notifications/:id/read', requireAuth, async (req, res) => {
  await db().from('notifications').update({ read_at: new Date().toISOString() }).eq('id', String(req.params.id)).eq('user_id', req.user!.id);
  res.json({ ok: true });
});
