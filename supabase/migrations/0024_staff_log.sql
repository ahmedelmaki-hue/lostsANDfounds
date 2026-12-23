-- =====================================================================
-- 0024: who did what in the dashboard.
--
-- One row per decision of a manager or a moderator: reports approved,
-- rejected or deleted, photos, flags, duplicates, accounts and staff.
-- Names and titles are copied into the row, and nothing points at other
-- tables, so the record stays when the report or the account is gone.
--
-- The backend may add and read rows, not change or delete them.
-- Only a manager sees the log in the dashboard.
--
-- Run once in Supabase -> SQL Editor. Safe to run again.
-- =====================================================================

create table if not exists public.staff_log (
  id          uuid primary key default gen_random_uuid(),
  staff_id    uuid not null,
  staff_name  text not null,          -- as it was then
  staff_level text not null check (staff_level in ('manager', 'moderator')),
  action      text not null,          -- services/staffLog.ts
  report_id   uuid,                   -- the report it was about, if any
  account_id  uuid,                   -- the account it was about, if any
  subject     text,                   -- its title or name, as it was then
  details     text,                   -- the reason given, if any
  created_at  timestamptz not null default now()
);
create index if not exists staff_log_created_idx on public.staff_log (created_at desc);
create index if not exists staff_log_staff_idx on public.staff_log (staff_id, created_at desc);

alter table public.staff_log enable row level security;  -- no policies: only the backend reads it
revoke all on table public.staff_log from public, anon, authenticated, service_role;
grant select, insert on table public.staff_log to service_role;
