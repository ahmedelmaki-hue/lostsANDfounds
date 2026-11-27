import type { NextFunction, Request, Response } from 'express';
import { db } from '../lib/supabase.js';
import { forbidden, unauthorized } from '../lib/errors.js';

export interface AuthUser {
  id: string;
  role: 'user' | 'admin';
  isBlocked: boolean;
  displayName: string | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/** Verifies the Supabase access token (Authorization: Bearer <jwt>) and loads the profile. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw unauthorized();

    const { data, error } = await db().auth.getUser(token);
    if (error || !data.user) throw unauthorized('Invalid or expired session');

    const { data: profile } = await db()
      .from('profiles')
      .select('id, role, is_blocked, display_name')
      .eq('id', data.user.id)
      .maybeSingle();

    req.user = {
      id: data.user.id,
      role: profile?.role ?? 'user',
      isBlocked: profile?.is_blocked ?? false,
      displayName: profile?.display_name ?? null,
    };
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

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (req.user?.role !== 'admin') return next(forbidden('Administrator access required'));
  next();
}
