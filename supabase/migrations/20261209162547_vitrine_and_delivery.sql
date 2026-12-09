-- Stage 19 · a unit product may be in the vitrine, in the delivery menu or in
-- both (AD-035).
--
-- Until now delivery_only (stage 17, AD-032) made a unit product either a
-- vitrine product (pickup) or a delivery product (delivery), so selling the
-- same item in both places took two products. Now the product says where it
-- is shown: in_vitrine and in_delivery, at least one of them on. Stock stays
-- one per store: a sale in either place takes from the same units.
--
-- Only adds: the two flags, the backfill, a trigger keeping delivery_only in
-- step (the code in production reads and writes it until the new code is
-- deployed), two checks and order_channel knowing a new channel, 'ambos'.
-- place_order does not change: 'ambos' hits none of its channel refusals, so
-- an order of products shown in both places may leave by pickup or delivery;
-- the site sends pickup for the vitrine and delivery for the delivery menu.
-- With no product in both places, every order gets the same channel as before.

alter table public.products
  add column in_vitrine boolean not null default true,
  add column in_delivery boolean not null default false;

comment on column public.products.in_vitrine is
  'Stage 19 (AD-035): unit product shown in the vitrine (pickup). Only read for type vitrine, not seasonal.';
comment on column public.products.in_delivery is
  'Stage 19 (AD-035): unit product shown in the delivery menu (delivery), under any category.';
comment on column public.products.delivery_only is
  'Stage 17 (AD-032), kept in step by a trigger since stage 19: in_delivery and not in_vitrine.';

update public.products
set in_vitrine = not delivery_only,
    in_delivery = delivery_only;

-- delivery_only follows the flags. A write that changes only delivery_only
-- (the panel before this stage) sets the flags from it, as stage 17 meant it.
create function public.sync_product_channels()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.delivery_only and not new.in_delivery then
      new.in_delivery := true;
      new.in_vitrine := false;
    end if;
  elsif new.delivery_only is distinct from old.delivery_only
        and new.in_vitrine is not distinct from old.in_vitrine
        and new.in_delivery is not distinct from old.in_delivery then
    new.in_delivery := new.delivery_only;
    new.in_vitrine := not new.delivery_only;
  end if;
  new.delivery_only := new.in_delivery and not new.in_vitrine;
  return new;
end;
$$;

revoke execute on function public.sync_product_channels() from public, anon, authenticated;

create trigger sync_product_channels
  before insert or update on public.products
  for each row execute function public.sync_product_channels();

alter table public.products
  add constraint in_delivery_is_unit check (not in_delivery or (type = 'vitrine' and not seasonal)),
  add constraint unit_has_a_place check (type <> 'vitrine' or seasonal or in_vitrine or in_delivery);

-- channel of an order, from evaluated lines ----------------------------------
-- Each ready-now line is shown in the vitrine only (v), in the delivery menu
-- only (d, also a legacy delivery category) or in both (b). As stage 18:
-- sazonal for seasonal products alone, misto when they mix; delivery when a
-- d line goes with b lines only, misto with anything else; retirada with any
-- v line. New: ambos, only b lines (pickup or delivery), plus made-to-order.

create or replace function public.order_channel(p_lines jsonb)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with line as (
    select coalesce(p.seasonal, false) as seasonal,
           case
             when coalesce(p.seasonal, false) then null
             when c.kind = 'delivery' then 'd'
             when p.type = 'vitrine' and p.in_delivery and p.in_vitrine then 'b'
             when p.type = 'vitrine' and p.in_delivery then 'd'
             when p.type in ('vitrine', 'vitrine_kg') then 'v'
           end as place
    from jsonb_array_elements(p_lines) l
    left join public.products p
      on p.id = case when coalesce(l ->> 'product_id', '') ~ '^[0-9a-f-]{36}$' then (l ->> 'product_id')::uuid end
    left join public.categories c on c.id = p.category_id
  )
  select case
           when bool_or(seasonal) and bool_or(place is not null) then 'misto'
           when bool_or(seasonal) then 'sazonal'
           when bool_or(place = 'd') and bool_or(place is null or place = 'v') then 'misto'
           when bool_or(place = 'd') then 'delivery'
           when bool_or(place = 'v') then 'retirada'
           when bool_or(place = 'b') then 'ambos'
           else 'livre'
         end
  from line;
$$;

revoke execute on function public.order_channel(jsonb) from public, anon, authenticated;
