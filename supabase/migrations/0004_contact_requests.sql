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
