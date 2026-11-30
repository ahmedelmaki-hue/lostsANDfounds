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
