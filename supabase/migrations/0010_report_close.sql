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
