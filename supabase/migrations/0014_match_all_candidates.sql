-- Matching: no report is left out because of its category.
-- Replaces one function (and 0013); no table or report is changed. Safe to run more than once.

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
