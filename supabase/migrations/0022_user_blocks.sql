-- =====================================================================
-- 0022: a person can block the other side of a chat.
--
-- Blocking closes the chat for both (it stays readable), ends the request
-- between them, and stops new requests and messages between the two people.
-- The blocked person is not told that they were blocked: they see that the
-- chat was closed. Lifting the block allows a new request; the old chat
-- stays closed. Administrators see how many people blocked an account.
--
-- Reachable only by the backend (service role).
-- Run once in Supabase -> SQL Editor. Safe to run again.
-- =====================================================================

create table if not exists public.user_blocks (
  blocker_id       uuid not null references public.profiles(id) on delete cascade,
  blocked_id       uuid not null references public.profiles(id) on delete cascade,
  conversation_id  uuid references public.conversations(id) on delete set null,  -- where it happened
  created_at       timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index if not exists user_blocks_blocked_idx on public.user_blocks (blocked_id);

alter table public.user_blocks enable row level security;  -- no policies: app users never read it directly
revoke all on table public.user_blocks from anon, authenticated;
grant all on table public.user_blocks to service_role;
