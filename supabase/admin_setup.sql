-- REPLACED by the manager script since migration 0015 (staff sign in with a username):
--   cd backend && npm run manager
-- An administrator made with this file alone can no longer open the dashboard.
--
-- Promote an account to administrator for the web dashboard.
--
-- 1. Supabase Dashboard -> Authentication -> Users -> "Add user" -> create a user
--    with an e-mail and password (tick "Auto confirm user").
-- 2. Replace the e-mail below and run this in the SQL editor.
--    (Works even if the user was created before the schema was installed.)

insert into profiles (id, role, display_name)
select id, 'admin', 'Administrator' from auth.users where email = 'ali@gmail.com'
on conflict (id) do update set role = 'admin',
  display_name = coalesce(profiles.display_name, 'Administrator');

-- Check: one row with role = admin
select p.id, u.email, p.role from profiles p join auth.users u on u.id = p.id where p.role = 'admin';
