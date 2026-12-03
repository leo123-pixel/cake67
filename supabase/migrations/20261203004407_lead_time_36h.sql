-- Made-to-order lead time goes from 48h (and 72h on the personalized cakes)
-- to 36h (pedido no Claude Code em 2026-12-03). The lead time stays per
-- product and editable in the panel; this only moves the current ones and
-- the default for new products. Orders already placed keep their date.

alter table public.products alter column lead_time_hours set default 36;

update public.products
set lead_time_hours = 36
where type not in ('vitrine', 'vitrine_kg')
  and lead_time_hours in (48, 72);
