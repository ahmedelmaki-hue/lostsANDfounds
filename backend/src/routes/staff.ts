import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { conflict, forbidden } from '../lib/errors.js';
import { requireAuth, requireManager } from '../middleware/auth.js';
import { recordAction } from '../services/staffLog.js';
import { changeOwnPassword, createStaff, removeStaff, setPassword, staffLogin, staffRow, temporaryPassword } from '../services/staff.js';

/** Signing in to the dashboard, the own password, and the accounts a manager looks after. */
export const staffRouter = Router();

// On top of the wait per username: one address cannot try many usernames.
const limiter = rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many attempts. Try again in a few minutes.' } });

staffRouter.post('/staff/login', limiter, async (req, res) => {
  const body = z.object({ username: z.string().min(1).max(60), password: z.string().min(1).max(200) }).parse(req.body);
  res.setHeader('Cache-Control', 'no-store');
  res.json(await staffLogin(body.username, body.password));
});

staffRouter.post('/staff/password', limiter, requireAuth, async (req, res) => {
  const body = z.object({ current: z.string().min(1).max(200), next: z.string().min(1).max(200) }).parse(req.body);
  if (!req.user!.staff) throw forbidden('Administrator access required');
  res.setHeader('Cache-Control', 'no-store');
  res.json(await changeOwnPassword(req.user!.id, body.current, body.next));
});

/** A manager adds moderators; managers are added with the script. */
staffRouter.post('/admin/staff', requireAuth, requireManager, async (req, res) => {
  const body = z.object({ username: z.string().max(60), display_name: z.string().trim().min(2).max(40) }).parse(req.body);
  const password = temporaryPassword();
  const id = await createStaff({ username: body.username, displayName: body.display_name, level: 'moderator', password, mustChange: true, createdBy: req.user!.id });
  res.setHeader('Cache-Control', 'no-store');
  await recordAction(req.user, 'staff_added', { accountId: id, subject: body.display_name });
  // The only time the password is ever sent.
  res.status(201).json({ id, username: (await staffRow(id)).username, password });
});

staffRouter.post('/admin/staff/:id/password', requireAuth, requireManager, async (req, res) => {
  const id = String(req.params.id);
  if (id === req.user!.id) throw conflict('Change your own password from the account menu.');
  const { username, level } = await staffRow(id);
  if (level === 'manager') throw conflict('A manager can only be changed with the script.'); // the password is shown to whoever asks for it
  const password = temporaryPassword();
  await setPassword(id, password, true);
  await recordAction(req.user, 'staff_password_reset', { accountId: id, subject: username });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ id, username, password });
});

staffRouter.delete('/admin/staff/:id', requireAuth, requireManager, async (req, res) => {
  const id = String(req.params.id);
  const { username } = await staffRow(id); // gone after the next line
  await removeStaff(id);
  await recordAction(req.user, 'staff_removed', { accountId: id, subject: username });
  res.status(204).end();
});
