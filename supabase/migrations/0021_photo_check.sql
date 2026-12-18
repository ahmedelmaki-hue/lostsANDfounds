-- =====================================================================
-- 0021: a photo that may show personal data waits for a moderator.
--
-- When the AI sees an ID card, a passport or a bank card in the photos of a
-- report, they are hidden from other people until a moderator decides: the
-- photos are fine (the AI was wrong), or one of them is removed.
--   photo_check: null = nothing to check, 'hidden' = waiting, 'ok' = checked.
--
-- Run once in Supabase -> SQL Editor. Safe to run again.
-- =====================================================================

alter table public.reports add column if not exists photo_check text;
alter table public.reports drop constraint if exists reports_photo_check_values;
alter table public.reports add constraint reports_photo_check_values check (photo_check in ('hidden', 'ok'));

-- The view the API reads, with the new column at the end.
create or replace view public.reports_public with (security_invoker = true) as
  select r.id, r.user_id, r.type, r.title, r.description, r.category, r.color, r.brand,
         r.event_date, r.city, r.address_text, r.photos, r.status, r.ai_status,
         r.ai_attributes, r.created_at,
         extensions.st_y(r.location::extensions.geometry) as lat,
         extensions.st_x(r.location::extensions.geometry) as lng,
         r.photo_check
  from public.reports r;

-- Reports the AI already flagged: hidden at once, and shown to the moderators.
update public.reports set photo_check = 'hidden'
where photo_check is null
  and coalesce(array_length(photos, 1), 0) > 0
  and ai_attributes ->> 'contains_sensitive_document' = 'true';
