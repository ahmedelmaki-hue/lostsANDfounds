import type { NextFunction, Request, Response } from 'express';
import { db } from '../lib/supabase.js';
import { forbidden, unauthorized } from '../lib/errors.js';
import { parseLang, type Lang } from '../services/notificationText.js';
import { staffRights, type StaffLevel } from '../services/staff.js';

export interface AuthUser {
  id: string;
  role: 'user' | 'admin';
  isBlocked: boolean;
  displayName: string | null;
  /** Rights in the dashboard; null for everyone else, and for staff that was stopped. */
  staff: { level: StaffLevel; username: string | null; mustChange: boolean } | null;
  lastSignInAt: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/** Last language saved per user by this server process, so the profile is only written when it changes. */
const savedLanguage = new Map<string, Lang>();

/**
 * The mobile app sends its language as a bare "ar" / "en" Accept-Language header on
 * every request. It is saved on the profile so notifications use the same language
 * (migration 0007). Browser headers such as "en-US,en;q=0.9" are ignored, and the
 * write runs in the background without delaying the request.
 */
export function rememberLanguage(userId: string, header: string | string[] | undefined): void {
  if (header !== 'ar' && header !== 'en') return;
  if (savedLanguage.get(userId) === header) return;
  savedLanguage.set(userId, header);
  // On failure (e.g. before migration 0007 the column is missing) forget it and retry on a later request.
  void Promise.resolve(db().from('profiles').update({ language: header }).eq('id', userId)).then(
    ({ error }) => {
      if (error) savedLanguage.delete(userId);
    },
    () => savedLanguage.delete(userId),
  );
}

/** Verifies the Supabase access token (Authorization: Bearer <jwt>) and loads the profile. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw unauthorized();

    const { data, error } = await db().auth.getUser(token);
    if (error || !data.user) throw unauthorized('Invalid or expired session');

    const { data: profile, error: profileError } = await db()
      .from('profiles')
      .select('id, role, is_blocked, display_name')
      .eq('id', data.user.id)
      .maybeSingle();
    // Without the profile nobody can tell whether this person is blocked.
    if (profileError) throw new Error(profileError.message);

    const staff = profile?.role === 'admin' && !profile.is_blocked ? await staffRights(data.user.id) : null;
    // Supabase also lets people sign up with an e-mail, straight through its own API. The phone number
    // is what keeps fake accounts, and blocked people coming back, out: without a confirmed one there
    // is no access. Staff sign in with a username instead.
    if (!staff && !data.user.phone_confirmed_at) {
      throw forbidden(
        parseLang(req.headers['accept-language']) === 'en'
          ? 'This account has no verified phone number. Sign out and sign in with your phone.'
          : 'هذا الحساب ليس له رقم هاتف مؤكد. سجّل الخروج ثم ادخل برقم هاتفك.',
      );
    }

    req.user = {
      id: data.user.id,
      role: profile?.role ?? 'user',
      isBlocked: profile?.is_blocked ?? false,
      displayName: profile?.display_name ?? null,
      staff,
      lastSignInAt: data.user.last_sign_in_at ?? null,
    };
    rememberLanguage(data.user.id, req.headers['accept-language']);
    next();
  } catch (e) {
    next(e);
  }
}

/** Blocked users can read but not create content. */
export function requireNotBlocked(req: Request, _res: Response, next: NextFunction) {
  if (req.user?.isBlocked) return next(forbidden('Your account has been blocked by an administrator'));
  next();
}

/** Any staff member, manager or moderator. */
export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!req.user?.staff) return next(forbidden('Administrator access required'));
  if (req.user.staff.mustChange) return next(forbidden('Change your temporary password first.'));
  next();
}

export function requireManager(req: Request, res: Response, next: NextFunction) {
  requireAdmin(req, res, (e?: unknown) => {
    if (e) return next(e);
    if (req.user!.staff!.level !== 'manager') return next(forbidden('Only a manager can do this.'));
    next();
  });
}
