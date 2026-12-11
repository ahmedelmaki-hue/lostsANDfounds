-- =====================================================================
-- 0012: duplicate report detection (proposal: "likely duplicates are
-- flagged for user confirmation or administrator review").
--
-- 1. The same person posting the same item twice is caught in the app
--    before publishing (no table needed).
-- 2. Two different people reporting the same item: after a report is
--    analysed, the backend compares it with reports of the SAME type; a very
--    high weighted score that Claude Haiku confirms is stored here for an
--    administrator, who closes one of them as a duplicate or dismisses it.
--
-- Only the API (service role) reads or writes this table.
-- Run once in Supabase -> SQL Editor. Safe to run again.
-- =====================================================================

create table if not exists public.duplicate_candidates (
  id              uuid primary key default gen_random_uuid(),
  report_id       uuid not null references public.reports(id) on delete cascade, -- the newer report
  other_report_id uuid not null references public.reports(id) on delete cascade, -- the earlier report
  score           numeric(5,2) not null,            -- weighted score, 0..100
  ai_confidence   numeric(4,3),                     -- Claude Haiku's confidence, 0..1 (null without AI)
  ai_reason       text,
  status          text not null default 'open' check (status in ('open', 'confirmed', 'dismissed')),
  closed_report_id uuid references public.reports(id) on delete set null,      -- closed as the duplicate
  decided_by      uuid references public.profiles(id) on delete set null,
  decided_at      timestamptz,
  created_at      timestamptz not null default now(),
  unique (report_id, other_report_id),
  check (report_id <> other_report_id)
);
create index if not exists duplicate_candidates_status_idx on public.duplicate_candidates (status, created_at desc);
create index if not exists duplicate_candidates_other_idx on public.duplicate_candidates (other_report_id);

alter table public.duplicate_candidates enable row level security; -- no policies: API only
revoke all on table public.duplicate_candidates from anon, authenticated;
grant all on table public.duplicate_candidates to service_role;

-- A report closed by an administrator as a duplicate of another one.
do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.reports'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%close_reason%'
  loop
    execute format('alter table public.reports drop constraint %I', c);
  end loop;
end $$;
alter table public.reports add constraint reports_close_reason_check
  check (close_reason in ('found_myself', 'returned_outside', 'not_needed', 'duplicate'));
