import { db, must, PHOTO_BUCKET } from '../lib/supabase.js';

/**
 * Deletes these files, except the ones a report still shows: a name that is free again could be
 * filled with a different picture (see migration 0018).
 */
export async function removePhotoFiles(paths: string[]) {
  if (!paths.length) return;
  const others = must(await db().from('reports').select('photos').overlaps('photos', paths)) as { photos: string[] }[];
  const used = new Set(others.flatMap((o) => o.photos));
  const unused = paths.filter((p) => !used.has(p));
  if (unused.length) await db().storage.from(PHOTO_BUCKET).remove(unused);
}

/** Long enough for any report being written, and for a smart search to be refined. */
export const UNUSED_FOR_MS = 86_400_000;

/**
 * Removes photos that no report shows, a day after they were uploaded: from reports that were never
 * sent, and from smart searches (migration 0020). Returns how many. Before that migration it does nothing.
 */
export async function removeUnusedPhotos(now = Date.now()): Promise<number> {
  let removed = 0;
  // In rounds, so that a large backlog goes too; the limit keeps one bad answer from doing much.
  for (let round = 0; round < 20; round++) {
    const { data, error } = await db().rpc('unused_photos', { p_before: new Date(now - UNUSED_FOR_MS).toISOString(), p_limit: 500 });
    if (error) {
      if (!/unused_photos/.test(error.message)) console.error('[photos] unused:', error.message);
      return removed;
    }
    const paths = (data ?? []) as string[];
    if (!paths.length) break;
    const { error: e2 } = await db().storage.from(PHOTO_BUCKET).remove(paths);
    if (e2) {
      console.error('[photos] remove:', e2.message);
      break;
    }
    removed += paths.length;
    if (paths.length < 500) break;
  }
  if (removed) console.log(`[photos] removed ${removed} unused photo(s)`);
  return removed;
}
