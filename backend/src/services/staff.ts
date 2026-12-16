import { randomInt, randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { env } from '../config.js';
import { db, must } from '../lib/supabase.js';
import { badRequest, conflict, forbidden, HttpError, notFound, unauthorized } from '../lib/errors.js';

/**
 * Staff accounts of the dashboard (migration 0015): username + password, two levels.
 *
 * Supabase Auth needs an e-mail for a password account, so each one gets a random internal
 * address that is never shown and cannot be guessed: passwords can only be tried through
 * staffLogin, which counts the failures.
 */
export type StaffLevel = 'manager' | 'moderator';

export interface StaffRow {
  id: string;
  username: string;
  level: StaffLevel;
  must_change_password: boolean;
}

const INTERNAL_DOMAIN = '@staff.lostfound.invalid'; // ".invalid" is reserved: no mail can ever be sent there
const internalEmail = () => `${randomUUID()}${INTERNAL_DOMAIN}`;

export const normalizeUsername = (v: string) => v.trim().toLowerCase();
export const USERNAME = /^[a-z][a-z0-9._-]{2,29}$/;

export function checkUsername(v: string): string {
  const username = normalizeUsername(v);
  if (!USERNAME.test(username)) throw badRequest('The username is 3 to 30 English letters or digits and starts with a letter.');
  return username;
}

export const MIN_PASSWORD = 8;
export function checkPassword(password: string, username: string) {
  if (password.length < MIN_PASSWORD) throw badRequest('The password needs at least 8 characters.');
  if (password.length > 72) throw badRequest('The password is too long.'); // bcrypt reads 72 bytes
  if (password.toLowerCase().includes(username)) throw badRequest('The password must not contain the username.');
  if (/^(.)\1*$/.test(password) || /^(?:0123456789|1234567890|12345678|123456789|password.*|qwerty.*)$/i.test(password)) throw badRequest('This password is too easy to guess.');
}

/** Easy to read out and to type: no 0/o, 1/l/i. About 59 bits. */
export function temporaryPassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  const part = () => Array.from({ length: 4 }, () => letters[randomInt(letters.length)]).join('');
  return `${part()}-${part()}-${part()}`;
}

// ---------------------------------------------------------------------------
// Wrong passwords: after five, the username waits 15 minutes. Kept in memory: the
// server only forgets when it restarts, and it sleeps no sooner than the wait is over.
// Unknown usernames are counted too, so the answer never tells whether one exists.
// ---------------------------------------------------------------------------
export const MAX_FAILURES = 5;
export const LOCK_MS = 15 * 60_000;
const failures = new Map<string, { n: number; until: number }>();

function checkLock(username: string) {
  const f = failures.get(username);
  if (!f) return;
  if (f.until <= Date.now()) failures.delete(username);
  else if (f.n >= MAX_FAILURES) throw new HttpError(429, 'Too many wrong passwords. Try again in 15 minutes.');
}

function countFailure(username: string) {
  if (failures.size > 10_000) for (const [k, f] of failures) if (f.until <= Date.now()) failures.delete(k);
  failures.set(username, { n: (failures.get(username)?.n ?? 0) + 1, until: Date.now() + LOCK_MS });
}

// ---------------------------------------------------------------------------

/** A client of its own, so that signing somebody in never touches the service client. */
const authClient = () =>
  createClient(env().SUPABASE_URL, env().SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }).auth;

async function emailOf(id: string): Promise<string | null> {
  const { data } = await db().auth.admin.getUserById(id);
  return data.user?.email ?? null;
}

async function tryPassword(username: string, email: string | null, password: string) {
  checkLock(username);
  countFailure(username); // counted first, so that many tries at once cannot slip through
  const auth = authClient();
  // An unknown username takes as long as a wrong password.
  const { data, error } = await auth.signInWithPassword({ email: email ?? internalEmail(), password });
  if (error && error.status && error.status >= 500) {
    failures.delete(username);
    throw new HttpError(503, 'Sign-in is temporarily unavailable. Try again in a minute.');
  }
  if (error || !data.session || !email) throw unauthorized('Wrong username or password.');
  failures.delete(username);
  return { auth, session: data.session };
}

export async function staffLogin(rawUsername: string, password: string) {
  const username = normalizeUsername(rawUsername);
  const row = must(await db().from('staff_accounts').select('id, username, level, must_change_password').eq('username', username).maybeSingle()) as StaffRow | null;
  const email = row ? await emailOf(row.id) : null;
  const { auth, session } = await tryPassword(username, email, password);
  const profile = must(await db().from('profiles').select('role, is_blocked').eq('id', row!.id).maybeSingle()) as { role: string; is_blocked: boolean } | null;
  if (profile?.role !== 'admin' || profile.is_blocked) {
    await auth.signOut({ scope: 'local' });
    throw forbidden('This account has been stopped. Ask the manager.');
  }
  // An account from before usernames: now that this works, its old e-mail stops being a way in.
  if (!email!.endsWith(INTERNAL_DOMAIN)) await db().auth.admin.updateUserById(row!.id, { email: internalEmail(), email_confirm: true });
  return { access_token: session.access_token, refresh_token: session.refresh_token };
}

/**
 * The person changes their own password. Supabase then ends every session of the account, this
 * one too, so the answer is a new session to go on with; other devices stay signed out.
 */
export async function changeOwnPassword(id: string, current: string, next: string) {
  const row = await staffRow(id);
  checkPassword(next, row.username);
  if (next === current) throw badRequest('Choose a password different from the current one.');
  const email = await emailOf(id);
  await tryPassword(row.username, email, current).catch((e) => {
    throw e instanceof HttpError && e.status === 401 ? badRequest('The current password is wrong.') : e;
  });
  const { error } = await db().auth.admin.updateUserById(id, { password: next });
  if (error) throw badRequest(error.message);
  must(await db().from('staff_accounts').update({ must_change_password: false }).eq('id', id).select('id'));
  const { session } = await tryPassword(row.username, email, next);
  return { access_token: session.access_token, refresh_token: session.refresh_token };
}

export async function staffRow(id: string): Promise<StaffRow> {
  const row = must(await db().from('staff_accounts').select('id, username, level, must_change_password').eq('id', id).maybeSingle()) as StaffRow | null;
  if (!row) throw notFound('This account has no dashboard username.');
  return row;
}

async function usernameFree(username: string) {
  if (must(await db().from('staff_accounts').select('id').eq('username', username).maybeSingle())) throw conflict('This username is already taken.');
}

export interface NewStaff {
  username: string;
  displayName: string;
  level: StaffLevel;
  password: string;
  mustChange: boolean;
  createdBy: string | null;
}

export async function createStaff(s: NewStaff): Promise<string> {
  const username = checkUsername(s.username);
  await usernameFree(username);
  const { data, error } = await db().auth.admin.createUser({ email: internalEmail(), password: s.password, email_confirm: true });
  if (error || !data.user) throw new HttpError(502, `The account could not be created: ${error?.message ?? 'no answer'}`);
  const id = data.user.id;
  try {
    must(await db().from('profiles').upsert({ id, display_name: s.displayName, role: 'admin' }).select('id'));
    must(await db().from('staff_accounts').insert({ id, username, level: s.level, must_change_password: s.mustChange, created_by: s.createdBy }).select('id'));
  } catch (e) {
    await db().auth.admin.deleteUser(id); // never leave half an account behind
    throw e;
  }
  return id;
}

/** Gives an administrator from before usernames a username (the manager script). */
export async function attachStaff(id: string, rawUsername: string, level: StaffLevel) {
  const username = checkUsername(rawUsername);
  await usernameFree(username);
  must(await db().from('staff_accounts').insert({ id, username, level, must_change_password: false }).select('id'));
}

/** A new password chosen for somebody: every device is signed out. */
export async function setPassword(id: string, password: string, mustChange: boolean) {
  // Marked first: from here on an old session can do nothing but change the password.
  must(await db().from('staff_accounts').update({ must_change_password: mustChange }).eq('id', id).select('id'));
  const { error } = await db().auth.admin.updateUserById(id, { password });
  if (error) throw new HttpError(502, `The password could not be changed: ${error.message}`);
  const { error: e2 } = await db().rpc('end_user_sessions', { p_user: id });
  if (e2) console.error('[staff] sessions not ended:', e2.message);
  failures.delete((await staffRow(id)).username);
}

export async function removeStaff(id: string) {
  const row = await staffRow(id);
  if (row.level === 'manager') throw conflict('A manager can only be changed with the script.');
  // Out at once, even if a later step fails.
  must(await db().from('profiles').update({ role: 'user', is_blocked: true }).eq('id', id).select('id'));
  must(await db().from('staff_accounts').delete().eq('id', id).select('id'));
  const { error } = await db().auth.admin.deleteUser(id);
  if (error) console.error('[staff] sign-in not deleted:', error.message);
}

/**
 * What this administrator may do, read on every request. Null = no dashboard rights.
 * Before migration 0015 there is no table: administrators keep the rights they had.
 */
export async function staffRights(id: string): Promise<{ level: StaffLevel; username: string | null; mustChange: boolean } | null> {
  const { data, error } = await db().from('staff_accounts').select('id, username, level, must_change_password').eq('id', id).maybeSingle();
  if (error) {
    if (['42P01', 'PGRST205'].includes(error.code)) return { level: 'manager', username: null, mustChange: false };
    throw new Error(error.message);
  }
  return data ? { level: data.level, username: data.username, mustChange: data.must_change_password } : null;
}
