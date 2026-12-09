-- Stage 18 · seasonal products: the Natal 2026 chocotones (AD-033).
--
-- A seasonal product is a unit product (type 'vitrine', stock per store)
-- shown only on the season page (/natal), never in the vitrine or the
-- delivery menu. Unlike those, the customer picks how it leaves: delivery
-- (Juma fee, as the delivery menu) or pickup at the store.
--
-- Only adds: the flag, a check and order_channel knowing the new channel.
-- place_order does not change: 'sazonal' hits none of its channel refusals,
-- so it takes 'retirada' and 'entrega'. The flag starts off everywhere, so
-- the site in production behaves the same until a product is marked.

alter table public.products
  add column seasonal boolean not null default false;

alter table public.products
  add constraint seasonal_is_unit check (not seasonal or (type = 'vitrine' and not delivery_only));

comment on column public.products.seasonal is
  'Stage 18 (AD-033): unit product of the season page (/natal), sold by delivery or pickup, never in the vitrine or the delivery menu.';

-- channel of an order, from evaluated lines ----------------------------------
-- sazonal: only seasonal products (delivery or pickup); seasonal with any
-- other ready-now product is misto. Otherwise as stage 17: delivery for
-- flagged products (or a legacy delivery category), retirada for other
-- showcase products, livre for made-to-order only.

create or replace function public.order_channel(p_lines jsonb)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with line as (
    select coalesce(p.seasonal, false) as seasonal,
           not coalesce(p.seasonal, false)
             and (coalesce(p.delivery_only, false) or coalesce(c.kind = 'delivery', false)) as delivery,
           p.type
    from jsonb_array_elements(p_lines) l
    left join public.products p
      on p.id = case when coalesce(l ->> 'product_id', '') ~ '^[0-9a-f-]{36}$' then (l ->> 'product_id')::uuid end
    left join public.categories c on c.id = p.category_id
  )
  select case
           when bool_or(seasonal) and bool_or(not seasonal and (delivery or type in ('vitrine', 'vitrine_kg'))) then 'misto'
           when bool_or(seasonal) then 'sazonal'
           when bool_or(delivery) and bool_or(not delivery) then 'misto'
           when bool_or(delivery) then 'delivery'
           when bool_or(type in ('vitrine', 'vitrine_kg')) then 'retirada'
           else 'livre'
         end
  from line;
$$;

revoke execute on function public.order_channel(jsonb) from public, anon, authenticated;
