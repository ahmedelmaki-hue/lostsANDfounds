-- =====================================================================
-- 0019: nobody writes to the tables directly; everything goes through the API.
--
-- Signed-in people could still change their own profile straight in the database
-- (so the phone number a manager looks at could be anybody's), and blocked people
-- could still flag reports, past the check in the API. Staff could change the
-- profile of anyone. The app and the dashboard never use these rights.
--
-- A staff member who was stopped also loses direct reading at once.
--
-- Run once in Supabase -> SQL Editor. Safe to run again.
-- =====================================================================

revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;

drop policy if exists flags_insert         on public.flags;
drop policy if exists profiles_self_update on public.profiles;
drop policy if exists notif_mark_read      on public.notifications;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin' and not is_blocked);
$$;
