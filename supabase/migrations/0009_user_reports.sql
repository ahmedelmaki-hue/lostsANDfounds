-- =====================================================================
-- Reporting a user account (from the chat)
--
-- A person can report the other side of a chat (fraud, asking for money,
-- abuse, false ownership claim). Administrators review it in the dashboard
-- and can block the account. Chats stay private: an administrator sees the
-- messages only when the reporter chose to attach the chat to the report.
-- One report per reporter per account; the reported person never learns who
-- reported them. Reachable only by the backend (service role).
-- =====================================================================

create table if not exists user_reports (
  id               uuid primary key default gen_random_uuid(),
  reported_id      uuid not null references profiles(id) on delete cascade,
  reporter_id      uuid not null references profiles(id) on delete cascade,
  conversation_id  uuid references conversations(id) on delete set null,
  reason           text not null check (reason in ('fraud', 'abuse', 'false_claim', 'other')),
  details          text check (char_length(details) <= 500),
  include_chat     boolean not null default false,  -- the reporter agreed to show the chat to administrators
  status           flag_status not null default 'open',
  created_at       timestamptz not null default now(),
  unique (reported_id, reporter_id),
  check (reported_id <> reporter_id)
);
create index if not exists user_reports_status_idx on user_reports (status, created_at desc);

alter table user_reports enable row level security;  -- no policies: app users can never read it
revoke all on table user_reports from anon, authenticated;
grant all on table user_reports to service_role;
