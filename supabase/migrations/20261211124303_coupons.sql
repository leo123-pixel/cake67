-- Stage 21 · Discount coupons (AD-037).
--
-- The admin registers coupons in the panel; the customer types the code at
-- checkout. The discount is computed here, only over the products of the
-- channels the coupon covers, and never over the delivery fee:
-- total = subtotal - discount + fee, with the discount at most the products.
-- A checkout split in two orders gets the discount spread over both parts and
-- counts as one use.
--
-- Applied BEFORE the deploy. The site in production never sends a coupon, so
-- every order keeps discount 0 and the same total.

-- coupons ---------------------------------------------------------------------

create type public.coupon_kind as enum ('percentual', 'valor');

create table public.coupons (
  id uuid primary key default gen_random_uuid(),
  -- Stored in upper case, letters and digits only; the customer may type it
  -- in any case.
  code text not null unique,
  kind public.coupon_kind not null,
  -- percentual: 1 to 100 (%); valor: cents.
  value integer not null,
  -- Where the coupon applies: vitrine (pickup of ready-now items), delivery
  -- (ready-now items delivered), encomenda (cakes, cento, kits) and natal
  -- (seasonal products, ready-now or preorder).
  channels text[] not null,
  starts_at timestamptz,
  ends_at timestamptz,
  -- null = no limit. A use is a checkout (one or two orders) that was not
  -- cancelled nor expired.
  max_uses integer,
  once_per_customer boolean not null default false,
  -- Minimum of the products the coupon covers, in cents.
  min_subtotal_cents integer,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint coupon_code_format check (code ~ '^[A-Z0-9]{3,20}$'),
  constraint coupon_value_range check (
    case kind when 'percentual' then value between 1 and 100 else value between 1 and 10000000 end
  ),
  constraint coupon_channels_valid check (
    cardinality(channels) between 1 and 4
    and channels <@ array['vitrine', 'delivery', 'encomenda', 'natal']
  ),
  constraint coupon_period check (starts_at is null or ends_at is null or ends_at > starts_at),
  constraint coupon_max_uses_range check (max_uses is null or max_uses between 1 and 100000),
  constraint coupon_min_range check (min_subtotal_cents is null or min_subtotal_cents between 1 and 10000000)
);

comment on table public.coupons is
  'Stage 21 (AD-037): discount coupons typed at checkout; only over products, never over the delivery fee.';

create trigger set_updated_at before update on public.coupons
  for each row execute function public.set_updated_at();

alter table public.coupons enable row level security;

create policy "admin manages coupons" on public.coupons
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- No anon grant: the site checks a code only through quote_coupon.
grant select, insert, update, delete on public.coupons to authenticated;
grant all on public.coupons to service_role;

-- orders ------------------------------------------------------------------------

alter table public.orders
  add column coupon_id uuid references public.coupons (id) on delete restrict,
  add column coupon_code text,
  add column discount_cents integer not null default 0,
  add constraint discount_within_subtotal check (discount_cents between 0 and subtotal_cents),
  add constraint discount_has_coupon check (discount_cents = 0 or coupon_id is not null);

comment on column public.orders.discount_cents is
  'Stage 21 (AD-037): coupon discount over the products; never over the delivery fee.';

create index orders_coupon_idx on public.orders (coupon_id) where coupon_id is not null;

-- The total now takes the discount off the products. Nothing depends on the
-- column (no view, index or policy), so it is recreated with the new rule.
alter table public.orders drop column total_cents;
alter table public.orders
  add column total_cents integer generated always as
    (subtotal_cents - discount_cents + coalesce(delivery_fee_cents, 0)) stored;

-- rules ---------------------------------------------------------------------------

-- Where a line falls for a coupon. A product shown in the vitrine and in the
-- Delivery (stage 19) follows how its order leaves.
create function public.coupon_line_channel(
  p_type public.product_type,
  p_seasonal boolean,
  p_fulfillment public.fulfillment
)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when coalesce(p_seasonal, false) then 'natal'
    when p_type in ('bolo_kg', 'cento', 'kit') then 'encomenda'
    when p_fulfillment = 'entrega' then 'delivery'
    else 'vitrine'
  end;
$$;

-- Checks a coupon against the parts of a checkout and computes the discount
-- of each part. p_parts: [{fulfillment, lines: [{product_id, type, total_cents}]}].
-- p_whatsapp null skips the once-per-customer check (the checkout preview,
-- which does not reveal who used a coupon). Never raises: returns problem.
create function public.coupon_evaluate(p_coupon public.coupons, p_parts jsonb, p_whatsapp text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eligible integer[] := '{}';
  v_part jsonb;
  v_sum integer;
  v_total integer := 0;
  v_discount integer;
  v_discounts integer[] := '{}';
  v_given integer := 0;
  v_count integer;
  i integer;
begin
  if not p_coupon.active then
    return jsonb_build_object('problem', 'invalido');
  end if;
  if (p_coupon.starts_at is not null and p_coupon.starts_at > now())
     or (p_coupon.ends_at is not null and p_coupon.ends_at <= now()) then
    return jsonb_build_object('problem', 'fora_do_prazo');
  end if;
  if p_coupon.max_uses is not null
     and (select count(distinct coalesce(o.checkout_id, o.id)) from public.orders o
          where o.coupon_id = p_coupon.id and o.status not in ('cancelado', 'expirado')) >= p_coupon.max_uses then
    return jsonb_build_object('problem', 'esgotado');
  end if;
  if p_whatsapp is not null and p_coupon.once_per_customer and exists (
       select 1 from public.orders o
       where o.coupon_id = p_coupon.id and o.customer_whatsapp = p_whatsapp
         and o.status not in ('cancelado', 'expirado')) then
    return jsonb_build_object('problem', 'ja_usado');
  end if;

  for v_part in select value from jsonb_array_elements(p_parts) loop
    select coalesce(sum((l ->> 'total_cents')::integer), 0)::integer into v_sum
    from jsonb_array_elements(v_part -> 'lines') l
    left join public.products p on p.id = (l ->> 'product_id')::uuid
    where public.coupon_line_channel(
            (l ->> 'type')::public.product_type,
            p.seasonal,
            (v_part ->> 'fulfillment')::public.fulfillment
          ) = any(p_coupon.channels);
    v_eligible := v_eligible || v_sum;
    v_total := v_total + v_sum;
  end loop;

  if v_total = 0 then
    return jsonb_build_object('problem', 'sem_itens');
  end if;
  if p_coupon.min_subtotal_cents is not null and v_total < p_coupon.min_subtotal_cents then
    return jsonb_build_object('problem', 'minimo', 'min_subtotal_cents', p_coupon.min_subtotal_cents);
  end if;

  v_count := cardinality(v_eligible);
  if p_coupon.kind = 'percentual' then
    for i in 1 .. v_count loop
      v_discounts := v_discounts || round(v_eligible[i] * p_coupon.value / 100.0)::integer;
    end loop;
  else
    -- A fixed value goes to the parts by their weight; the last one takes the
    -- rounding, so the sum is exact.
    v_discount := least(p_coupon.value, v_total);
    for i in 1 .. v_count loop
      if i < v_count then
        v_sum := least(v_eligible[i], round(v_discount::numeric * v_eligible[i] / v_total)::integer);
      else
        v_sum := least(v_eligible[i], v_discount - v_given);
      end if;
      v_discounts := v_discounts || v_sum;
      v_given := v_given + v_sum;
    end loop;
  end if;

  return jsonb_build_object(
    'problem', null,
    'eligible_cents', v_total,
    'discount_cents', (select coalesce(sum(d), 0) from unnest(v_discounts) d),
    'parts', to_jsonb(v_discounts)
  );
end;
$$;

-- Checkout preview. p_parts: [{store_id, items, fulfillment}], the same parts
-- create_checkout gets. Prices come from evaluate_order_lines, never from the
-- browser; lines with a problem do not count.
create function public.quote_coupon(p_code text, p_parts jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  v_coupon public.coupons;
  v_part jsonb;
  v_parts jsonb := '[]'::jsonb;
  v_store uuid;
  v_fulfillment public.fulfillment;
  v_lines jsonb;
begin
  if v_code !~ '^[A-Z0-9]{3,20}$' then
    return jsonb_build_object('problem', 'invalido');
  end if;
  if jsonb_typeof(p_parts) is distinct from 'array' or jsonb_array_length(p_parts) not between 1 and 2 then
    raise exception 'one or two parts' using errcode = 'CK011', detail = 'parts';
  end if;

  select * into v_coupon from public.coupons where code = v_code;
  if v_coupon.id is null then
    return jsonb_build_object('problem', 'invalido');
  end if;

  for v_part in select value from jsonb_array_elements(p_parts) loop
    begin
      v_store := (v_part ->> 'store_id')::uuid;
      v_fulfillment := (v_part ->> 'fulfillment')::public.fulfillment;
    exception when others then
      raise exception 'invalid part' using errcode = 'CK011', detail = 'parts';
    end;
    if v_fulfillment is null then
      raise exception 'invalid part' using errcode = 'CK011', detail = 'parts';
    end if;
    select coalesce(jsonb_agg(l), '[]'::jsonb) into v_lines
    from jsonb_array_elements(public.evaluate_order_lines(v_store, v_part -> 'items')) l
    where l ->> 'problem' is null;
    v_parts := v_parts || jsonb_build_array(jsonb_build_object('fulfillment', v_fulfillment, 'lines', v_lines));
  end loop;

  return public.coupon_evaluate(v_coupon, v_parts, null)
         || jsonb_build_object('code', v_coupon.code, 'kind', v_coupon.kind, 'value', v_coupon.value);
end;
$$;

-- Applies a coupon to the orders just placed by create_checkout (same
-- transaction). Locks the coupon, so two checkouts never pass the use limit
-- together. Raises CK020 with the problem in the detail.
create function public.apply_coupon(p_code text, p_order_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coupon public.coupons;
  v_whatsapp text;
  v_parts jsonb := '[]'::jsonb;
  v_result jsonb;
  i integer;
begin
  select * into v_coupon from public.coupons
  where code = upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'))
  for update;
  if v_coupon.id is null then
    raise exception 'invalid coupon' using errcode = 'CK020', detail = 'invalido';
  end if;

  select customer_whatsapp into v_whatsapp from public.orders where id = p_order_ids[1];

  for i in 1 .. cardinality(p_order_ids) loop
    v_parts := v_parts || jsonb_build_array((
      select jsonb_build_object(
               'fulfillment', o.fulfillment,
               'lines', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'product_id', it.product_id, 'type', it.type, 'total_cents', it.total_cents))
                 from public.order_items it where it.order_id = o.id), '[]'::jsonb))
      from public.orders o where o.id = p_order_ids[i]
    ));
  end loop;

  v_result := public.coupon_evaluate(v_coupon, v_parts, v_whatsapp);
  if v_result ->> 'problem' is not null then
    raise exception 'coupon not applicable' using errcode = 'CK020', detail = v_result ->> 'problem';
  end if;

  for i in 1 .. cardinality(p_order_ids) loop
    update public.orders
    set coupon_id = v_coupon.id,
        coupon_code = v_coupon.code,
        discount_cents = (v_result -> 'parts' ->> (i - 1))::integer
    where id = p_order_ids[i];
  end loop;
end;
$$;

-- checkout ----------------------------------------------------------------------
-- Same as stage 14, plus the coupon (p_customer.coupon_code), applied after
-- the parts exist. An error of the coupon has the hint "coupon".
create or replace function public.create_checkout(p_customer jsonb, p_parts jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_checkout uuid;
  v_part jsonb;
  v_index integer := 0;
  v_store uuid;
  v_result jsonb;
  v_orders jsonb := '[]'::jsonb;
  v_state text;
  v_message text;
  v_detail text;
  -- stage 21
  v_ids uuid[] := '{}';
  v_coupon text;
begin
  if jsonb_typeof(p_parts) is distinct from 'array' or jsonb_array_length(p_parts) not between 1 and 2 then
    raise exception 'one or two parts' using errcode = 'CK011', detail = 'parts';
  end if;
  if jsonb_typeof(p_customer) is distinct from 'object' then
    raise exception 'customer is required' using errcode = 'CK011', detail = 'name';
  end if;
  if jsonb_array_length(p_parts) = 2 then
    v_checkout := gen_random_uuid();
  end if;

  for v_part in select value from jsonb_array_elements(p_parts) loop
    begin
      begin
        v_store := (v_part ->> 'store_id')::uuid;
      exception when others then
        raise exception 'store unavailable' using errcode = 'CK014';
      end;
      v_result := public.place_order(
        v_store,
        (p_customer - 'fulfillment' - 'scheduled_for' - 'delivery_quote_id' - 'delivery_address' - 'coupon_code')
          || jsonb_build_object(
               'fulfillment', v_part -> 'fulfillment',
               'scheduled_for', v_part -> 'scheduled_for',
               'delivery_quote_id', v_part -> 'delivery_quote_id'),
        coalesce(v_part -> 'items', 'null'::jsonb),
        v_checkout,
        true
      );
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
      raise exception using errcode = v_state, message = v_message, detail = v_detail, hint = 'part:' || v_index;
    end;
    v_orders := v_orders || jsonb_build_array(v_result);
    v_ids := v_ids || (select o.id from public.orders o where o.code = v_result ->> 'code');
    v_index := v_index + 1;
  end loop;

  if v_checkout is not null
     and (select count(distinct has_made_to_order) from public.orders where checkout_id = v_checkout) <> 2 then
    raise exception 'one ready-now part and one made-to-order part' using errcode = 'CK017', detail = 'misto';
  end if;

  -- stage 21 · coupon
  v_coupon := nullif(regexp_replace(coalesce(p_customer ->> 'coupon_code', ''), '\s', '', 'g'), '');
  if v_coupon is not null then
    begin
      perform public.apply_coupon(v_coupon, v_ids);
    exception when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
      raise exception using errcode = v_state, message = v_message, detail = v_detail, hint = 'coupon';
    end;
  end if;

  return jsonb_build_object('orders', v_orders);
end;
$$;

-- public order ------------------------------------------------------------------
-- Same as stage 14, plus the discount and the coupon code.
create or replace function public.get_order_public(p_code text, p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_store public.stores;
begin
  perform public.expire_orders();

  select * into v_order from public.orders where code = p_code and public_token = p_token;
  if v_order.id is null then
    return null;
  end if;
  select * into v_store from public.stores where id = v_order.store_id;

  return jsonb_build_object(
    'code', v_order.code,
    'status', v_order.status,
    'created_at', v_order.created_at,
    'expires_at', v_order.expires_at,
    'fulfillment', v_order.fulfillment,
    'delivery_address', v_order.delivery_address,
    'scheduled_for', v_order.scheduled_for,
    'customer_name', v_order.customer_name,
    'customer_whatsapp', v_order.customer_whatsapp,
    'notes', v_order.notes,
    'subtotal_cents', v_order.subtotal_cents,
    -- stage 21
    'discount_cents', v_order.discount_cents,
    'coupon_code', v_order.coupon_code,
    'has_made_to_order', v_order.has_made_to_order,
    'store', jsonb_build_object(
      'name', v_store.name,
      'address', v_store.address,
      'whatsapp', case when v_order.has_made_to_order then v_store.whatsapp_made_to_order else v_store.whatsapp_ready end,
      'support_whatsapp', v_store.whatsapp_support
    ),
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'name', i.name_snapshot, 'type', i.type, 'qty', i.qty,
               'unit_price_cents', i.unit_price_cents, 'total_cents', i.total_cents, 'options', i.options)
             order by i.position), '[]'::jsonb)
      from public.order_items i where i.order_id = v_order.id
    ),
    -- Status history for the timeline: no actor, from_status or note (the
    -- cancel reason is internal).
    'events', (
      select coalesce(jsonb_agg(jsonb_build_object('status', e.to_status, 'at', e.created_at) order by e.id), '[]'::jsonb)
      from public.order_events e where e.order_id = v_order.id
    ),
    -- stage 12
    'payment', jsonb_build_object(
      'status', v_order.payment_status,
      'method', v_order.capture_method,
      'installments', v_order.installments,
      'amount_cents', v_order.amount_cents,
      'paid_amount_cents', v_order.paid_amount_cents,
      'paid_at', v_order.paid_at,
      'receipt_url', case when v_order.payment_status in ('pago', 'conferir') then v_order.receipt_url end,
      'handle', case when public.online_payment_eligible(v_order, v_store) then v_store.payment_handle end,
      -- stage 14: codes of the other parts paid in the same link
      'paid_with', (select coalesce(jsonb_agg(o.code order by o.code), '[]'::jsonb) from public.orders o
                    where v_order.payment_lead_id is not null and o.payment_lead_id = v_order.payment_lead_id
                      and o.id <> v_order.id)
    ),
    -- stage 14: the other part of the same checkout. The token is the one the
    -- customer got with this order (same checkout), so the page can link it.
    'linked', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'code', o.code,
               'token', o.public_token,
               'status', o.status,
               'has_made_to_order', o.has_made_to_order,
               'fulfillment', o.fulfillment,
               'scheduled_for', o.scheduled_for,
               'total_cents', o.total_cents,
               'store_name', s.name,
               'payment_status', o.payment_status,
               'payable', o.status = 'novo' and public.online_payment_eligible(o, s) and s.payment_handle is not null,
               'handle', case when public.online_payment_eligible(o, s) then s.payment_handle end
             ) order by o.code), '[]'::jsonb)
      from public.orders o
      join public.stores s on s.id = o.store_id
      where v_order.checkout_id is not null and o.checkout_id = v_order.checkout_id and o.id <> v_order.id
    )
  );
end;
$$;

-- report ------------------------------------------------------------------------
-- Same as stage 12, except that revenue is net of discounts (products minus
-- discount, no delivery fee) and the totals carry the discounts given.
create or replace function public.report_summary(p_from date, p_to date, p_store_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not public.is_admin() then
    raise exception 'report is admin only' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 400 then
    raise exception 'invalid period' using errcode = 'CK011', detail = 'period';
  end if;

  with scoped as (
    select o.id, o.store_id, o.status,
           o.subtotal_cents - o.discount_cents as subtotal_cents, -- stage 21
           o.discount_cents,
           (o.created_at at time zone 'America/Campo_Grande')::date as day,
           o.status in ('confirmado', 'em_producao', 'pronto', 'entregue') as counted,
           case when o.payment_status = 'pago' then coalesce(o.amount_cents, 0) else 0 end as online_cents
    from public.orders o
    where (o.created_at at time zone 'America/Campo_Grande')::date between p_from and p_to
      and (p_store_id is null or o.store_id = p_store_id)
  ),
  totals as (
    select
      count(*) filter (where counted) as orders,
      coalesce(sum(subtotal_cents) filter (where counted), 0) as revenue,
      coalesce(sum(online_cents) filter (where counted), 0) as online,
      coalesce(sum(discount_cents) filter (where counted), 0) as discount, -- stage 21
      count(*) filter (where counted and discount_cents > 0) as discounted, -- stage 21
      count(*) filter (where status = 'cancelado') as cancelled,
      coalesce(sum(subtotal_cents) filter (where status = 'cancelado'), 0) as cancelled_cents,
      count(*) filter (where status = 'expirado') as expired,
      coalesce(sum(subtotal_cents) filter (where status = 'expirado'), 0) as expired_cents,
      count(*) filter (where status = 'novo') as pending,
      coalesce(sum(subtotal_cents) filter (where status = 'novo'), 0) as pending_cents
    from scoped
  ),
  by_day as (
    select day, count(*) as orders, sum(subtotal_cents) as revenue
    from scoped where counted group by day
  ),
  by_store as (
    select s.id, s.name, s.sort, count(*) as orders, sum(sc.subtotal_cents) as revenue, sum(sc.online_cents) as online
    from scoped sc join public.stores s on s.id = sc.store_id
    where sc.counted
    group by s.id, s.name, s.sort
  ),
  lines as (
    select coalesce(i.product_id::text, 'snapshot:' || i.name_snapshot) as key,
           i.product_id, i.name_snapshot, i.type, i.qty, i.total_cents,
           -- bolo_kg lines are one cake each; the weight goes to kg
           case when i.type = 'bolo_kg' then (i.options ->> 'weight_kg')::numeric end as kg
    from public.order_items i join scoped sc on sc.id = i.order_id
    where sc.counted
  ),
  top as (
    select l.key,
           coalesce(max(p.name), max(l.name_snapshot)) as name,
           max(l.type::text) as type,
           max(l.product_id::text) as product_id,
           sum(case when l.type = 'bolo_kg' then 1 else l.qty end) as units,
           sum(l.kg) as kg,
           sum(l.total_cents) as revenue
    from lines l left join public.products p on p.id = l.product_id
    group by l.key
    order by units desc, revenue desc, name
    limit 10
  )
  select jsonb_build_object(
    'totals', (
      select jsonb_build_object(
        'orders', t.orders,
        'revenue_cents', t.revenue,
        'online_cents', t.online,
        'avg_ticket_cents', case when t.orders > 0 then round(t.revenue::numeric / t.orders)::integer end,
        'discount', jsonb_build_object('count', t.discounted, 'cents', t.discount), -- stage 21
        'cancelled', jsonb_build_object('count', t.cancelled, 'cents', t.cancelled_cents),
        'expired', jsonb_build_object('count', t.expired, 'cents', t.expired_cents),
        'pending', jsonb_build_object('count', t.pending, 'cents', t.pending_cents)
      ) from totals t
    ),
    'by_day', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'orders', d.orders, 'revenue_cents', d.revenue) order by d.day)
      from by_day d
    ), '[]'::jsonb),
    'by_store', coalesce((
      select jsonb_agg(jsonb_build_object(
        'store_id', b.id, 'name', b.name, 'orders', b.orders, 'revenue_cents', b.revenue,
        'online_cents', b.online,
        'avg_ticket_cents', round(b.revenue::numeric / b.orders)::integer
      ) order by b.sort, b.name)
      from by_store b
    ), '[]'::jsonb),
    'top_products', coalesce((
      select jsonb_agg(jsonb_build_object(
        'product_id', tp.product_id, 'name', tp.name, 'type', tp.type,
        'units', tp.units, 'kg', tp.kg, 'revenue_cents', tp.revenue
      ) order by tp.units desc, tp.revenue desc, tp.name)
      from top tp
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

-- grants ------------------------------------------------------------------------
-- create or replace keeps the grants of create_checkout, get_order_public and
-- report_summary.

revoke execute on function public.coupon_line_channel(public.product_type, boolean, public.fulfillment) from public, anon, authenticated;
revoke execute on function public.coupon_evaluate(public.coupons, jsonb, text) from public, anon, authenticated;
revoke execute on function public.apply_coupon(text, uuid[]) from public, anon, authenticated;
revoke execute on function public.quote_coupon(text, jsonb) from public;
grant execute on function public.coupon_line_channel(public.product_type, boolean, public.fulfillment) to service_role;
grant execute on function public.coupon_evaluate(public.coupons, jsonb, text) to service_role;
grant execute on function public.apply_coupon(text, uuid[]) to service_role;
grant execute on function public.quote_coupon(text, jsonb) to anon, authenticated, service_role;
