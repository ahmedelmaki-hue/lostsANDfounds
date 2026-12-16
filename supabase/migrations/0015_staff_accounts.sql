-- =====================================================================
-- 0015: staff accounts for the dashboard.
--
-- Staff sign in with a username and a password. A manager may do everything;
-- a moderator reviews reports and reported content. The first manager is added
-- with the script `npm run manager` (backend); managers add moderators in the
-- dashboard.
--
-- Only the API (service role) reads or writes this table.
-- Run once in Supabase -> SQL Editor, BEFORE the new dashboard is published.
-- Safe to run again.
-- =====================================================================

create table if not exists public.staff_accounts (
  id                   uuid primary key references public.profiles(id) on delete cascade,
  username             text not null unique check (username ~ '^[a-z][a-z0-9._-]{2,29}$'),
  level                text not null check (level in ('manager', 'moderator')),
  must_change_password boolean not null default false,   -- true after a temporary password
  created_by           uuid references public.profiles(id) on delete set null,
  created_at           timestamptz not null default now()
);

alter table public.staff_accounts enable row level security; -- no policies: API only
revoke all on table public.staff_accounts from anon, authenticated;
grant all on table public.staff_accounts to service_role;

-- The database trusts administrators with everything: every chat, the private
-- details of a report, and the role of any account. The dashboard never needs that
-- (it goes through the API), so from now on it is for managers only.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p join staff_accounts s on s.id = p.id
    where p.id = auth.uid() and p.role = 'admin' and not p.is_blocked
      and s.level = 'manager' and not s.must_change_password
  );
$$;

-- Signs an account out everywhere, e.g. after a manager gave it a new password.
create or replace function public.end_user_sessions(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  delete from auth.sessions where user_id = p_user;
$$;
revoke execute on function public.end_user_sessions(uuid) from public, anon, authenticated;
grant execute on function public.end_user_sessions(uuid) to service_role;
