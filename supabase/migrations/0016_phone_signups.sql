-- =====================================================================
-- 0016: an account needs a phone number.
--
-- E-mail stays enabled in Supabase Auth because staff accounts need it, and
-- that left a second way in: anyone could sign up with an e-mail, without a
-- phone, and a blocked person could come back that way.
-- Existing accounts are not changed. The API refuses accounts without a
-- confirmed phone as well (backend/src/middleware/auth.ts).
--
-- Run once in Supabase -> SQL Editor. Safe to run again.
-- =====================================================================

create or replace function public.handle_new_user() returns trigger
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
