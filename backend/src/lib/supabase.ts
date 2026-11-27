import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '../config.js';

let client: SupabaseClient | null = null;

/** Service-role client. Bypasses RLS — every route must authorise explicitly. */
export function db(): SupabaseClient {
  if (!client) {
    client = createClient(env().SUPABASE_URL, env().SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

export const PHOTO_BUCKET = 'report-photos';

/** Turns storage paths into short-lived signed URLs (1 hour). */
export async function signPhotos(paths: string[]): Promise<string[]> {
  if (!paths.length) return [];
  const { data, error } = await db().storage.from(PHOTO_BUCKET).createSignedUrls(paths, 3600);
  if (error || !data) return [];
  return data.map((d) => d.signedUrl).filter((u): u is string => Boolean(u));
}

/** Downloads a stored photo and returns it base64-encoded for the AI model. */
export async function downloadPhoto(path: string): Promise<{ data: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' } | null> {
  const { data, error } = await db().storage.from(PHOTO_BUCKET).download(path);
  if (error || !data) return null;
  const buf = Buffer.from(await data.arrayBuffer());
  const type = data.type === 'image/png' ? 'image/png' : data.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
  return { data: buf.toString('base64'), mediaType: type };
}

/** Throws on a Supabase error so routes can rely on the error middleware. */
export function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}
