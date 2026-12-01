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
