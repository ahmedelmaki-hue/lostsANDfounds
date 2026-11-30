-- =====================================================================
-- Location privacy
-- The exact location of a report (coordinates and street address) is shown
-- only to its owner and to administrators. Everyone else sees the city.
--
-- The API enforces this (backend/src/services/reports.ts). Signed-in users
-- must not be able to bypass it by reading the tables directly through the
-- Supabase Data API with their own session, so direct read access to the
-- report tables is withdrawn here. The mobile app and the dashboard read
-- reports only through the API; the backend uses the service role and is
-- not affected. Matching keeps using the exact location inside the database.
--
-- Side effect (intended): RLS policies on matches, claims and report_secrets
-- look up the reports table, so direct reads of those tables by end users
-- now fail too. Nothing uses them directly; the API remains the only path.
-- =====================================================================

revoke select on table public.reports        from anon, authenticated;
revoke select on table public.reports_public from anon, authenticated;
