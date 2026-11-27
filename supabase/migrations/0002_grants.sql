-- =====================================================================
-- Table privileges for the Data API roles.
-- Newer Supabase projects do not grant these automatically, which causes
-- "permission denied for table ...". Row Level Security still decides
-- which rows each user can see; these grants only allow access to the tables.
-- =====================================================================

grant usage on schema public to anon, authenticated, service_role;

-- Backend (service role): full access, bypasses RLS.
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Signed-in users (mobile app / dashboard via supabase-js): read through RLS,
-- plus the few direct writes that RLS policies allow.
grant select on all tables in schema public to authenticated;
grant update on profiles, notifications to authenticated;
grant insert on messages, flags to authenticated;
grant execute on function is_admin(), admin_stats() to authenticated;

-- Anonymous visitors: only the category list.
grant select on categories to anon;

-- Apply the same rules to tables created later.
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant select on tables to authenticated;
