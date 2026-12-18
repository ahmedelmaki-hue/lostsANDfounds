-- =====================================================================
-- Lost & Found — COMPLETE DATABASE SETUP (single script)
--
-- Use this on a NEW, EMPTY Supabase project:
--   Supabase Dashboard -> SQL Editor -> New query -> paste everything -> Run
--
-- It is the ten migrations combined, in order:
--   0001_init.sql              tables, PostGIS, RLS, photo bucket, functions
--   0002_grants.sql            table privileges for the Data API roles
--   0003_location_privacy.sql  exact locations: owner and admins only
--   0004_contact_requests.sql  chats start only from an accepted request;
--                              request content is private to the two parties
--   0005_cash_category.sql     "Cash / Money" category (no photos, no amounts)
--   0006_conversation_read_state.sql  unread messages per side of a chat
--   0007_profile_language.sql  language of each user's notifications
--   0008_handover_codes.sql    verified handover with a QR / 6-digit code
--   0009_user_reports.sql      reporting a user account from the chat
--   0010_report_close.sql      close reason and reopening a closed report
--
-- Everything runs in one transaction: if any statement fails, nothing is
-- kept, so you can fix the problem and run the whole script again.
-- Run it only once per project (a second run fails with "already exists").
-- =====================================================================

begin;

-- #####################################################################
-- PART 1 / 10 — 0001_init.sql
-- #####################################################################

-- =====================================================================
-- AI-Powered Lost & Found Management System — initial schema
-- Supabase PostgreSQL + PostGIS + Row Level Security
-- =====================================================================

-- Supabase convention: extensions live in the "extensions" schema.
create extension if not exists postgis with schema extensions;

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type user_role       as enum ('user', 'admin');
create type report_type     as enum ('lost', 'found');
create type report_status   as enum ('pending', 'approved', 'rejected', 'matched', 'returned', 'closed');
create type ai_status       as enum ('pending', 'done', 'failed', 'skipped');
create type match_status    as enum ('suggested', 'confirmed', 'dismissed');
create type claim_status    as enum ('pending', 'approved', 'rejected', 'returned', 'cancelled');
create type flag_status     as enum ('open', 'resolved', 'dismissed');

-- Item categories are a lookup table so admins can extend them without a migration.
create table categories (
  slug        text primary key,
  name_en     text not null,
  name_ar     text not null,
  sort_order  int  not null default 0
);

insert into categories (slug, name_en, name_ar, sort_order) values
  ('wallet',      'Wallet / Purse',        'محفظة',            1),
  ('phone',       'Mobile phone',          'هاتف محمول',       2),
  ('electronics', 'Electronics',           'إلكترونيات',       3),
  ('keys',        'Keys',                  'مفاتيح',           4),
  ('bag',         'Bag / Backpack',        'حقيبة',            5),
  ('documents',   'Documents / ID cards',  'وثائق / بطاقات',   6),
  ('jewelry',     'Jewelry / Watch',       'مجوهرات / ساعة',   7),
  ('clothing',    'Clothing',              'ملابس',            8),
  ('glasses',     'Glasses',               'نظارات',           9),
  ('pet',         'Pet',                   'حيوان أليف',       10),
  ('other',       'Other',                 'أخرى',             99);

-- ---------------------------------------------------------------------
-- Profiles (1:1 with auth.users). Phone is stored but never exposed to
-- other users — the API only returns display_name / city.
-- ---------------------------------------------------------------------
create table profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  display_name  text,
  phone         text,
  city          text,
  role          user_role not null default 'user',
  is_blocked    boolean   not null default false,
  fcm_token     text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

-- Create a profile automatically when a user signs up (phone OTP or email).
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- People sign up with a phone number. Staff accounts (backend/src/services/staff.ts) have an
  -- internal address instead, on a domain that can never receive the confirmation e-mail.
  if nullif(new.phone, '') is null and coalesce(new.email, '') not like '%@staff.lostfound.invalid' then
    raise exception 'A phone number is required to sign up';
  end if;
  insert into profiles (id, phone) values (new.id, new.phone)
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ---------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------
create table reports (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references profiles(id) on delete cascade,
  type           report_type not null,
  title          text not null check (char_length(title) between 3 and 120),
  description    text not null default '' check (char_length(description) <= 2000),
  category       text not null references categories(slug),
  color          text,
  brand          text,
  event_date     date not null,
  location       extensions.geography(Point, 4326),
  city           text,
  address_text   text,
  photos         text[] not null default '{}',
  photo_check    text check (photo_check in ('hidden', 'ok')),  -- photos that may show personal data (0021)      -- storage object paths
  status         report_status not null default 'pending',
  rejection_reason text,
  ai_status      ai_status not null default 'pending',
  ai_attributes  jsonb,
  ai_error       text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index reports_location_idx  on reports using gist (location);
create index reports_lookup_idx    on reports (type, category, status, event_date);
create index reports_user_idx      on reports (user_id);
create index reports_city_idx      on reports (city);
create index reports_text_idx      on reports using gin (to_tsvector('simple', title || ' ' || description));

-- Confidential ownership-verification details. Kept in a separate table so
-- that they can never leak through a "select * from reports" and are never
-- sent to the AI model or shown in search results.
create table report_secrets (
  report_id   uuid primary key references reports(id) on delete cascade,
  secret      text not null check (char_length(secret) between 3 and 500)
);

-- ---------------------------------------------------------------------
-- Matches proposed by the AI pipeline
-- ---------------------------------------------------------------------
create table matches (
  id               uuid primary key default gen_random_uuid(),
  lost_report_id   uuid not null references reports(id) on delete cascade,
  found_report_id  uuid not null references reports(id) on delete cascade,
  score            numeric(5,2) not null,           -- final hybrid score 0..100
  filter_score     numeric(5,2) not null,
  ai_score         numeric(5,2),
  distance_km      numeric(8,2),
  day_gap          int,
  reasons          text,
  status           match_status not null default 'suggested',
  lost_dismissed   boolean not null default false,  -- "not mine", pressed by the owner of the lost report
  found_dismissed  boolean not null default false,  -- the same for the found report
  created_at       timestamptz not null default now(),
  unique (lost_report_id, found_report_id)
);
create index matches_lost_idx  on matches (lost_report_id);
create index matches_found_idx on matches (found_report_id);

-- ---------------------------------------------------------------------
-- In-platform messaging (no phone numbers exchanged)
-- ---------------------------------------------------------------------
create table conversations (
  id               uuid primary key default gen_random_uuid(),
  report_id        uuid not null references reports(id) on delete cascade,  -- the report being discussed
  match_id         uuid references matches(id) on delete set null,
  report_owner_id  uuid not null references profiles(id) on delete cascade,
  initiator_id     uuid not null references profiles(id) on delete cascade,
  created_at       timestamptz not null default now(),
  last_message_at  timestamptz not null default now(),
  unique (report_id, initiator_id),
  check (report_owner_id <> initiator_id)
);

create table messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references conversations(id) on delete cascade,
  sender_id        uuid not null references profiles(id) on delete cascade,
  body             text not null check (char_length(body) between 1 and 2000),
  created_at       timestamptz not null default now()
);
create index messages_conv_idx on messages (conversation_id, created_at);

-- ---------------------------------------------------------------------
-- Ownership claims / recovery workflow
-- ---------------------------------------------------------------------
create table claims (
  id               uuid primary key default gen_random_uuid(),
  found_report_id  uuid not null references reports(id) on delete cascade,
  lost_report_id   uuid references reports(id) on delete set null,
  claimant_id      uuid not null references profiles(id) on delete cascade,
  answer           text not null check (char_length(answer) between 3 and 1000),
  status           claim_status not null default 'pending',
  decided_by       uuid references profiles(id),
  decision_note    text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index claims_found_idx on claims (found_report_id);
create unique index claims_one_open_per_user
  on claims (found_report_id, claimant_id) where status in ('pending', 'approved');

-- ---------------------------------------------------------------------
-- Notifications (in-app inbox; pushes are sent alongside via FCM)
-- ---------------------------------------------------------------------
create table notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles(id) on delete cascade,
  type        text not null,          -- match | report_approved | report_rejected | claim | message | status
  title       text not null,
  body        text not null,
  data        jsonb not null default '{}',
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index notifications_user_idx on notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------
-- Abuse / suspicious content flags
-- ---------------------------------------------------------------------
create table flags (
  id           uuid primary key default gen_random_uuid(),
  report_id    uuid not null references reports(id) on delete cascade,
  reporter_id  uuid not null references profiles(id) on delete cascade,
  reason       text not null check (char_length(reason) between 3 and 500),
  status       flag_status not null default 'open',
  created_at   timestamptz not null default now(),
  unique (report_id, reporter_id)
);

-- ---------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------
create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- Users may edit their own profile but never their role or blocked flag.
-- (Requests from the service-role backend have no auth.uid() and are allowed.)
create or replace function protect_profile_columns() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_admin() then
    new.role := old.role;
    new.is_blocked := old.is_blocked;
  end if;
  return new;
end $$;

create trigger profiles_protect before update on profiles for each row execute function protect_profile_columns();
create trigger profiles_touch before update on profiles for each row execute function touch_updated_at();
create trigger reports_touch  before update on reports  for each row execute function touch_updated_at();
create trigger claims_touch   before update on claims   for each row execute function touch_updated_at();

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin' and not is_blocked);
$$;

-- Stage 1 of the matching pipeline: cheap candidate filtering by
-- opposite type, category, distance and time. The AI only sees what
-- survives this step.
create or replace function match_candidates(
  p_report_id   uuid,
  p_max_km      double precision default 25,
  p_days_before int default 3,
  p_days_after  int default 45,
  p_limit       int default 500
) returns table (
  id           uuid,
  distance_km  double precision,
  day_gap      int
)
language sql stable security definer set search_path = public, extensions as $$
  with src as (select * from reports where id = p_report_id)
  select r.id,
         case when r.location is null or src.location is null then null
              else st_distance(r.location, src.location) / 1000.0 end as distance_km,
         -- day_gap > 0 means the item was found after it was lost (expected)
         case when src.type = 'lost' then (r.event_date - src.event_date)
              else (src.event_date - r.event_date) end as day_gap
  from reports r, src
  where r.id <> src.id
    and r.type <> src.type
    and r.user_id <> src.user_id
    and r.status in ('approved', 'matched')
    and (
      r.location is null or src.location is null
      or st_dwithin(r.location, src.location, p_max_km * 1000)
    )
    and (
      case when src.type = 'lost' then (r.event_date - src.event_date)
           else (src.event_date - r.event_date) end
    ) between -p_days_before and p_days_after
  -- The category only decides who is compared first. People file the same thing differently,
  -- so the kind of item is checked by the backend (matching/itemKind.ts).
  order by (r.category = src.category or r.category = 'other' or src.category = 'other') desc,
           abs(r.event_date - src.event_date), distance_km nulls last
  limit p_limit;
$$;

revoke execute on function match_candidates(uuid, double precision, int, int, int) from public, anon, authenticated;

-- Reports visible on the map / search with coordinates exposed as numbers.
create or replace view reports_public with (security_invoker = true) as
  select r.id, r.user_id, r.type, r.title, r.description, r.category, r.color, r.brand,
         r.event_date, r.city, r.address_text, r.photos, r.status, r.ai_status,
         r.ai_attributes, r.created_at,
         extensions.st_y(r.location::extensions.geometry) as lat,
         extensions.st_x(r.location::extensions.geometry) as lng,
         r.photo_check
  from reports r;

-- Statistics for the dashboard.
create or replace function admin_stats() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'totals', (select jsonb_build_object(
        'reports',   count(*),
        'lost',      count(*) filter (where type = 'lost'),
        'found',     count(*) filter (where type = 'found'),
        'pending',   count(*) filter (where status = 'pending'),
        'matched',   count(*) filter (where status = 'matched'),
        'returned',  count(*) filter (where status = 'returned')
      ) from reports),
    'users',   (select count(*) from profiles),
    'blocked', (select count(*) from profiles where is_blocked),
    'matches', (select count(*) from matches),
    'open_flags', (select count(*) from flags where status = 'open'),
    'pending_claims', (select count(*) from claims where status = 'pending'),
    'by_city', coalesce((select jsonb_agg(x order by x.count desc) from (
        select coalesce(city, 'Unknown') as city, count(*) as count,
               count(*) filter (where type = 'lost')  as lost,
               count(*) filter (where type = 'found') as found
        from reports group by 1 order by 2 desc limit 15) x), '[]'::jsonb),
    'by_category', coalesce((select jsonb_agg(x order by x.count desc) from (
        select category, count(*) as count,
               count(*) filter (where type = 'lost') as lost
        from reports group by 1) x), '[]'::jsonb),
    'by_day', coalesce((select jsonb_agg(x order by x.day) from (
        select to_char(d::date, 'YYYY-MM-DD') as day,
               (select count(*) from reports where created_at::date = d::date and type = 'lost')  as lost,
               (select count(*) from reports where created_at::date = d::date and type = 'found') as found
        from generate_series(current_date - 29, current_date, interval '1 day') d) x), '[]'::jsonb)
  ) where is_admin() or current_setting('role', true) = 'service_role';
$$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- The Node.js API uses the service-role key (bypasses RLS) and enforces
-- authorisation itself; these policies protect direct access from the
-- mobile app through supabase_flutter.
-- ---------------------------------------------------------------------
alter table categories     enable row level security;
alter table profiles       enable row level security;
alter table reports        enable row level security;
alter table report_secrets enable row level security;
alter table matches        enable row level security;
alter table conversations  enable row level security;
alter table messages       enable row level security;
alter table claims         enable row level security;
alter table notifications  enable row level security;
alter table flags          enable row level security;

create policy categories_read on categories for select using (true);

create policy profiles_self_read   on profiles for select using (id = auth.uid() or is_admin());
create policy profiles_admin_all   on profiles for all using (is_admin());

create policy reports_read on reports for select
  using (status in ('approved', 'matched', 'returned') or user_id = auth.uid() or is_admin());
-- No insert/update policies for normal users: reports are created and changed
-- only through the API, which enforces moderation, validation and rate limits.
create policy reports_admin_all on reports for all using (is_admin());

create policy secrets_owner on report_secrets for select
  using (exists (select 1 from reports r where r.id = report_id and (r.user_id = auth.uid() or is_admin())));

create policy matches_read on matches for select using (
  is_admin() or exists (select 1 from reports r
    where r.id in (lost_report_id, found_report_id) and r.user_id = auth.uid()));

create policy conv_read on conversations for select
  using (auth.uid() in (report_owner_id, initiator_id) or is_admin());
create policy messages_read on messages for select using (
  exists (select 1 from conversations c where c.id = conversation_id
          and (auth.uid() in (c.report_owner_id, c.initiator_id) or is_admin())));
create policy messages_insert on messages for insert with check (
  sender_id = auth.uid() and exists (select 1 from conversations c
    where c.id = conversation_id and auth.uid() in (c.report_owner_id, c.initiator_id)));

create policy claims_read on claims for select using (
  claimant_id = auth.uid() or is_admin()
  or exists (select 1 from reports r where r.id = found_report_id and r.user_id = auth.uid()));

create policy notif_own on notifications for select using (user_id = auth.uid());

create policy flags_admin  on flags for all using (is_admin());

-- ---------------------------------------------------------------------
-- Storage bucket for item photos (private; served through signed URLs).
-- Users may only upload into a folder named after their own user id.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-photos', 'report-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "photos upload own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'report-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "photos read own" on storage.objects for select to authenticated
  using (bucket_id = 'report-photos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
-- Photos no report uses, for the API to remove (migration 0020).
create index if not exists reports_photos_idx on public.reports using gin (photos);
create or replace function public.unused_photos(p_before timestamptz, p_limit int default 500)
returns setof text
language sql stable security definer set search_path = public, storage as $$
  select o.name from storage.objects o
  where o.bucket_id = 'report-photos'
    and o.created_at < p_before
    and not exists (select 1 from public.reports r where r.photos @> array[o.name])
  order by o.created_at
  limit p_limit;
$$;
revoke execute on function public.unused_photos(timestamptz, int) from public, anon, authenticated;
grant execute on function public.unused_photos(timestamptz, int) to service_role;

-- No delete policy: a photo that was reviewed cannot be swapped for another (migration 0018).

-- #####################################################################
-- PART 2 / 10 — 0002_grants.sql
-- #####################################################################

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
revoke select on table public.matches from anon, authenticated;  -- exact distances (migration 0018)
-- No direct writes: the app and the dashboard change everything through the API (migration 0019).
revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
grant execute on function is_admin(), admin_stats() to authenticated;

-- Anonymous visitors: only the category list.
grant select on categories to anon;

-- Apply the same rules to tables created later.
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant select on tables to authenticated;

-- #####################################################################
-- PART 3 / 10 — 0003_location_privacy.sql
-- #####################################################################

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

-- #####################################################################
-- PART 4 / 10 — 0004_contact_requests.sql
-- #####################################################################

-- =====================================================================
-- Contact requests (replaces "ownership claims" + open chat)
--
-- Every private chat now starts with a request that the other side accepts:
--   * The owner of a lost item, on a FOUND report: "This is mine" + a private
--     detail as proof. The finder compares it with the item in their hands.
--   * A finder, on a LOST report: "I found it" + a description of the item.
--     The owner checks it.
-- Only the two people involved ever see the request's message and the
-- finder's verification detail. Administrators see the request's status,
-- never its content, and cannot decide it.
--
-- The claims table is generalised for both directions (columns renamed;
-- foreign keys, indexes, constraints and policies follow the rename).
-- =====================================================================

alter table claims rename column found_report_id to report_id;            -- the report the request is about (its owner decides)
alter table claims rename column lost_report_id  to requester_report_id;  -- optional: the requester's own opposite report
alter table claims rename column claimant_id     to requester_id;
alter table claims rename column answer          to message;              -- proof / description written by the requester
alter table claims add column match_id uuid references matches(id) on delete set null;

alter index claims_found_idx         rename to claims_report_idx;
alter index claims_one_open_per_user rename to claims_one_open_per_requester;

comment on table claims is 'Contact requests. A private chat opens only when the report owner accepts. Content is visible to the two parties only.';
comment on column claims.message is 'Private: shown only to the requester and the report owner, never to administrators or the AI.';

-- Chat messages go through the API only (it masks phone numbers, enforces
-- account blocks and sends notifications). Remove the direct-insert path.
drop policy if exists messages_insert on messages;
revoke insert on table messages from authenticated;

-- #####################################################################
-- PART 5 / 10 — 0005_cash_category.sql
-- #####################################################################

-- =====================================================================
-- Cash / money category
--
-- Loose cash is treated like official documents: no photos (enforced by the
-- app and the API) and the amount is never published. The owner proves
-- ownership by stating the exact amount in a private contact request, which
-- only the finder sees.
-- =====================================================================

-- Make room after "Documents" so the list stays grouped.
update categories set sort_order = sort_order + 1 where sort_order between 7 and 98;

insert into categories (slug, name_en, name_ar, sort_order)
values ('cash', 'Cash / Money', 'نقود / مبلغ مالي', 7)
on conflict (slug) do update set name_en = excluded.name_en, name_ar = excluded.name_ar, sort_order = excluded.sort_order;

-- #####################################################################
-- PART 6 / 10 — 0006_conversation_read_state.sql
-- #####################################################################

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


-- #####################################################################
-- PART 7 / 10 — 0007_profile_language.sql
-- #####################################################################

-- =====================================================================
-- Notification language
--
-- The app sends its language (Accept-Language: ar | en) with every request,
-- and the backend saves it here, so notifications (in-app and push) are
-- written in the language the user chose in the app.
-- Existing users start in Arabic, the app's default language.
-- =====================================================================

alter table profiles
  add column if not exists language text not null default 'ar'
    check (language in ('ar', 'en'));


-- #####################################################################
-- PART 8 / 10 — 0008_handover_codes.sql
-- #####################################################################

-- =====================================================================
-- Verified handover (QR code + 6-digit code)
--
-- After a request is accepted, the person receiving the item (its owner)
-- shows a one-time code in the app; the person handing it over scans it
-- (or types the 6 digits). Only then is the request marked "returned" and
-- both reports closed.
--
-- Codes are stored hashed, expire after 10 minutes and allow 5 wrong tries.
-- The table is reachable only by the backend (service role): claims are
-- readable by both parties, so the code cannot live there.
-- =====================================================================

create table if not exists handover_codes (
  claim_id    uuid primary key references claims(id) on delete cascade,
  code_hash   text not null,
  expires_at  timestamptz not null,
  attempts    int not null default 0,
  created_at  timestamptz not null default now()
);

alter table handover_codes enable row level security;  -- no policies: app users can never read it
revoke all on table handover_codes from anon, authenticated;
grant all on table handover_codes to service_role;

-- When the handover was confirmed (the recorded recovery).
alter table claims add column if not exists returned_at timestamptz;


-- #####################################################################
-- PART 9 / 10 — 0009_user_reports.sql
-- #####################################################################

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


-- #####################################################################
-- PART 10 / 10 — 0010_report_close.sql
-- #####################################################################

-- =====================================================================
-- Closing and reopening a report
--
-- The owner closes a report when it is no longer needed (found it myself,
-- returned outside the app, not needed any more). The reason is kept for the
-- statistics, and the status before closing is remembered so the owner can
-- reopen a report closed by mistake without a new review.
-- =====================================================================

alter table reports
  add column if not exists close_reason text
    check (close_reason in ('found_myself', 'returned_outside', 'not_needed')),
  add column if not exists closed_from report_status;

commit;

-- =====================================================================
-- AFTER THE SCRIPT: create the administrator account
-- 1. Authentication -> Users -> "Add user" -> e-mail + password,
--    tick "Auto confirm user".
-- 2. Put that e-mail below, remove the leading "-- " from the 4 lines,
--    and run them in a new query.
-- =====================================================================
-- insert into profiles (id, role, display_name)
-- select id, 'admin', 'Administrator' from auth.users where email = 'YOUR-ADMIN-EMAIL@example.com'
-- on conflict (id) do update set role = 'admin',
--   display_name = coalesce(profiles.display_name, 'Administrator');
