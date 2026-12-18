-- =====================================================================
-- 0017: "Not mine" hides a match for the person who pressed it only.
--
-- Before, one side dismissing a match hid it from the other side as well,
-- for good: a finder's mistake could keep the owner from ever seeing that
-- the item was found. Each side now has its own mark; the status becomes
-- "dismissed" only when both sides said no.
--
-- Run once in Supabase -> SQL Editor, BEFORE the new API is published.
-- Safe to run again.
-- =====================================================================

alter table public.matches
  add column if not exists lost_dismissed  boolean not null default false,
  add column if not exists found_dismissed boolean not null default false;
