-- Stage 17 · the product says it is sold for delivery (AD-032).
--
-- Until now a product was in the delivery menu because its category was of
-- kind 'delivery' (stage 13, AD-022), so the panel needed a category named
-- "Delivery" for it. Now the product carries the flag: delivery_only. It is
-- a unit product (type 'vitrine', stock per store) shown in the delivery menu
-- under any category (Docinhos, Salgados...) and never in the vitrine.
--
-- Only adds: the flag, a check, the backfill and order_channel reading the
-- flag. Categories of kind 'delivery' still count as delivery, so the site in
-- production keeps working until the new code is deployed and the old
-- "Delivery" category is emptied in the panel.

alter table public.products
  add column delivery_only boolean not null default false;

alter table public.products
  add constraint delivery_only_is_unit check (not delivery_only or type = 'vitrine');

comment on column public.products.delivery_only is
  'Stage 17 (AD-032): unit product sold only in the delivery menu, never in the vitrine.';

update public.products p
set delivery_only = true
from public.categories c
where c.id = p.category_id and c.kind = 'delivery' and p.type = 'vitrine' and not p.delivery_only;

-- channel of an order, from evaluated lines ----------------------------------
-- delivery: flagged products (or still in a legacy delivery category);
-- retirada: other showcase products; livre: made-to-order only.

create or replace function public.order_channel(p_lines jsonb)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with line as (
    select coalesce(p.delivery_only, false) or coalesce(c.kind = 'delivery', false) as delivery,
           p.type
    from jsonb_array_elements(p_lines) l
    left join public.products p
      on p.id = case when coalesce(l ->> 'product_id', '') ~ '^[0-9a-f-]{36}$' then (l ->> 'product_id')::uuid end
    left join public.categories c on c.id = p.category_id
  )
  select case
           when bool_or(delivery) and bool_or(not delivery) then 'misto'
           when bool_or(delivery) then 'delivery'
           when bool_or(type in ('vitrine', 'vitrine_kg')) then 'retirada'
           else 'livre'
         end
  from line;
$$;

revoke execute on function public.order_channel(jsonb) from public, anon, authenticated;
