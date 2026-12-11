-- =====================================================================
-- 0011: live chat with Supabase Realtime.
--
-- The app subscribes to new rows of `messages` for the chat it has open,
-- instead of asking the API every few seconds. Realtime only delivers rows
-- the signed-in user may read under RLS, so each person receives the
-- messages of their own conversations only. Messages are still written
-- through the API alone (it masks phone numbers); see 0004.
--
-- Also: administrators no longer read chats directly from the database.
-- As the proposal says, an administrator sees a chat only when a user
-- attaches it to a fraud report; the API (service role) returns it there.
--
-- Run once in Supabase -> SQL Editor. Safe to run again.
-- =====================================================================

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;

drop policy if exists messages_read on public.messages;
create policy messages_read on public.messages for select using (
  exists (select 1 from public.conversations c
          where c.id = conversation_id
            and auth.uid() in (c.report_owner_id, c.initiator_id)));
