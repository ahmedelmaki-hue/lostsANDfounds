-- =====================================================================
-- 0018: an approved photo stays the approved photo, and the matches table
--       is read through the API only.
--
-- 1. People could delete their own photo straight from the storage and upload
--    another one under the same name: the report then showed a picture that no
--    moderator had seen. The API removes the photos of a deleted report itself,
--    and the app never deletes a file.
-- 2. The matches table holds the distance between two reports to 10 metres. The
--    API sends it rounded; nobody needs to read the table directly.
--
-- Run once in Supabase -> SQL Editor. Safe to run again.
-- =====================================================================

drop policy if exists "photos delete own" on storage.objects;

revoke select on table public.matches from anon, authenticated;
