-- =====================================================================
-- 0020: photos that no report uses are removed after a day.
--
-- A report that was never sent (the app closed while it was being published),
-- and the photos of a smart search, leave pictures in the storage that nobody
-- needs, private ones among them. The API asks for them with this function and
-- deletes them through the storage (deleting rows here would leave the files).
--
-- Run once in Supabase -> SQL Editor. Safe to run again.
-- =====================================================================

create index if not exists reports_photos_idx on public.reports using gin (photos);

create or replace function public.unused_photos(p_before timestamptz, p_limit int default 500)
returns setof text
language sql stable security definer set search_path = public, storage as $$
  select o.name from storage.objects o
  where o.bucket_id = 'report-photos'
    and o.created_at < p_before
    and not exists (select 1 from public.reports r where r.photos @> array[o.name])
  order by o.created_at
  limit p_limit;
$$;

revoke execute on function public.unused_photos(timestamptz, int) from public, anon, authenticated;
grant execute on function public.unused_photos(timestamptz, int) to service_role;
