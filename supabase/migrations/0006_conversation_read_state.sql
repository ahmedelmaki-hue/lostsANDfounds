-- =====================================================================
-- Read state for private chats
--
-- Each side of a conversation has the time it last read it. A conversation
-- is unread for a user when its last message is newer than their read time.
-- Sending a message also moves the sender's read time forward, so a user's
-- own messages never count as unread for them.
-- Existing conversations start as read (default now()).
-- =====================================================================

alter table conversations
  add column if not exists owner_last_read_at     timestamptz not null default now(),
  add column if not exists initiator_last_read_at timestamptz not null default now();
