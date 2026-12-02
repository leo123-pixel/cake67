-- Stage 14 · split checkout (AD-023).
--
-- One cart, up to two orders: the ready-now part (delivery or vitrine) and the
-- made-to-order part, each with its store, date, delivery and status, linked
-- by checkout_id. create_checkout creates them in one transaction.
-- Made-to-order delivery is the store's own car, always from one store
-- (settings.own_delivery_store_id), with the fee from a table in settings and
-- the km of the Juma estimate. Made-to-order orders may pay online now.
-- Parts of one checkout in the same store pay with one link: the link belongs
-- to the "lead" order (payment_lead_id), and settling it pays every part.
--
-- Applied BEFORE the deploy: create_order keeps its behavior for the site on
-- the air; the new site only calls create_checkout.

-- structure ---------------------------------------------------------------------

alter table public.orders
  add column checkout_id uuid,
  add column payment_lead_id uuid references public.orders (id) on delete set null,
  add column delivery_km numeric(8, 2) check (delivery_km >= 0),
  -- made-to-order delivery by the store's own car (fee from the settings table)
  add column own_delivery boolean not null default false;

create index orders_checkout_idx on public.orders (checkout_id) where checkout_id is not null;
create index orders_payment_lead_idx on public.orders (payment_lead_id) where payment_lead_id is not null;

alter table public.settings
  add column own_delivery_store_id uuid references public.stores (id) on delete set null,
  add column own_delivery_base_km numeric(4, 1) not null default 4
    check (own_delivery_base_km > 0 and own_delivery_base_km <= 50),
  add column own_delivery_base_cents integer not null default 2000
    check (own_delivery_base_cents between 0 and 30000),
  add column own_delivery_km_cents integer not null default 500
    check (own_delivery_km_cents between 0 and 10000),
  add column own_delivery_max_km numeric(4, 1) not null default 7
    check (own_delivery_max_km <= 50),
  add constraint settings_own_delivery_range check (own_delivery_max_km >= own_delivery_base_km);

-- Afonso Pena delivers the made-to-order cakes (Leonardo, 2026-12-02).
update public.settings
set own_delivery_store_id = (select id from public.stores where slug = 'afonso-pena')
where id = 1;

-- helpers -------------------------------------------------------------------------

-- Fee of the own delivery: base up to base_km, then km_cents per started km,
-- up to max_km. Beyond it, or without km: null (fee agreed on WhatsApp).
create function public.own_delivery_fee(p_km numeric)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when p_km is null or p_km < 0 or p_km > s.own_delivery_max_km then null
           when p_km <= s.own_delivery_base_km then s.own_delivery_base_cents
           else s.own_delivery_base_cents + ceil(p_km - s.own_delivery_base_km)::integer * s.own_delivery_km_cents
         end
  from public.settings s
  where s.id = 1;
$$;

-- place_order: the stage 13 create_order, plus the checkout id and the split
-- rules (only when p_split, so create_order keeps its behavior).
create function public.place_order(
  p_store_id uuid,
  p_customer jsonb,
  p_items jsonb,
  p_checkout_id uuid,
  p_split boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_whatsapp text;
  v_fulfillment public.fulfillment;
  v_address text;
  v_notes text;
  v_tax_id text;
  v_scheduled timestamptz;
  v_lines jsonb;
  v_bad jsonb;
  v_max_lead integer;
  v_reserved jsonb := '[]'::jsonb;
  v_out jsonb := '[]'::jsonb;
  v_row record;
  v_after integer;
  v_order public.orders;
  v_piece public.showcase_pieces; -- stage 10
  -- stage 11: delivery address in fields and the fee from a server quote
  v_street text;
  v_number text;
  v_complement text;
  v_district text;
  v_reference text;
  v_quote_id uuid;
  v_fee integer;
  v_channel text; -- stage 13
  -- stage 14
  v_km numeric;
  v_own boolean := false;
  v_own_store uuid;
begin
  perform public.expire_orders();

  if not exists (select 1 from public.stores where id = p_store_id and active) then
    raise exception 'store unavailable' using errcode = 'CK014';
  end if;

  -- customer --------------------------------------------------------------
  v_name := left(btrim(coalesce(p_customer ->> 'name', '')), 80);
  if v_name = '' then
    raise exception 'name is required' using errcode = 'CK011', detail = 'name';
  end if;

  v_whatsapp := regexp_replace(coalesce(p_customer ->> 'whatsapp', ''), '\D', '', 'g');
  if length(v_whatsapp) in (10, 11) then v_whatsapp := '55' || v_whatsapp; end if;
  if v_whatsapp !~ '^55\d{10,11}$' then
    raise exception 'invalid whatsapp' using errcode = 'CK011', detail = 'whatsapp';
  end if;

  if coalesce(p_customer ->> 'fulfillment', '') not in ('retirada', 'entrega') then
    raise exception 'invalid fulfillment' using errcode = 'CK011', detail = 'fulfillment';
  end if;
  v_fulfillment := (p_customer ->> 'fulfillment')::public.fulfillment;
  v_address := case when v_fulfillment = 'entrega'
                    then nullif(left(btrim(coalesce(p_customer ->> 'delivery_address', '')), 200), '') end;

  -- stage 11 · address in fields. Without any field (the site before this
  -- stage, during the deploy) the free-text address is kept, as before.
  if v_fulfillment = 'entrega' then
    v_street := nullif(left(btrim(coalesce(p_customer ->> 'delivery_street', '')), 120), '');
    v_number := nullif(left(btrim(coalesce(p_customer ->> 'delivery_number', '')), 20), '');
    v_complement := nullif(left(btrim(coalesce(p_customer ->> 'delivery_complement', '')), 60), '');
    v_district := nullif(left(btrim(coalesce(p_customer ->> 'delivery_district', '')), 80), '');
    v_reference := nullif(left(btrim(coalesce(p_customer ->> 'delivery_reference', '')), 120), '');

    if coalesce(v_street, v_number, v_complement, v_district, v_reference) is not null then
      if v_street is null then
        raise exception 'street is required' using errcode = 'CK011', detail = 'delivery_street';
      end if;
      if v_number is null then
        raise exception 'number is required' using errcode = 'CK011', detail = 'delivery_number';
      end if;
      if v_district is null then
        raise exception 'district is required' using errcode = 'CK011', detail = 'delivery_district';
      end if;
      v_address := public.format_delivery_address(v_street, v_number, v_complement, v_district, v_reference);

      -- The fee only comes from a quote the server stored (service role); a
      -- value sent by the browser is never read.
      if nullif(p_customer ->> 'delivery_quote_id', '') is not null then
        begin
          v_quote_id := (p_customer ->> 'delivery_quote_id')::uuid;
        exception when others then
          raise exception 'invalid delivery quote' using errcode = 'CK016';
        end;
        select q.fee_cents, q.km into v_fee, v_km
        from public.delivery_quotes q
        where q.id = v_quote_id
          and q.store_id = p_store_id
          and q.status = 'ok'
          and q.created_at > now() - interval '35 minutes'
          and public.delivery_address_key(q.street, q.number, q.district)
              = public.delivery_address_key(v_street, v_number, v_district);
        if v_fee is null then
          raise exception 'invalid delivery quote' using errcode = 'CK016';
        end if;
      end if;
    end if;
  end if;
  v_notes := nullif(left(btrim(coalesce(p_customer ->> 'notes', '')), 500), '');

  v_tax_id := nullif(regexp_replace(coalesce(p_customer ->> 'tax_id', ''), '\D', '', 'g'), '');
  if v_tax_id is not null and not public.is_valid_tax_id(v_tax_id) then
    raise exception 'invalid tax id' using errcode = 'CK011', detail = 'tax_id';
  end if;

  -- anti-abuse (AD-009) ----------------------------------------------------
  if jsonb_typeof(p_items) is distinct from 'array'
     or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'between 1 and 30 lines' using errcode = 'CK011', detail = 'items';
  end if;
  -- stage 14: the parts of one checkout count as one order.
  if (select count(distinct coalesce(checkout_id, id)) from public.orders
      where customer_whatsapp = v_whatsapp and status = 'novo'
        and (p_checkout_id is null or checkout_id is distinct from p_checkout_id)) >= 2 then
    raise exception 'too many open orders' using errcode = 'CK012';
  end if;

  -- lines -------------------------------------------------------------------
  v_lines := public.evaluate_order_lines(p_store_id, p_items);

  select coalesce(jsonb_agg(l ->> 'product_id') filter (where l ->> 'problem' = 'esgotado'), '[]'::jsonb)
    into v_bad from jsonb_array_elements(v_lines) l;
  if jsonb_array_length(v_bad) > 0 then
    raise exception 'out of stock' using errcode = 'CK010', detail = v_bad::text;
  end if;
  select coalesce(jsonb_agg(l ->> 'product_id') filter (where l ->> 'problem' is not null), '[]'::jsonb)
    into v_bad from jsonb_array_elements(v_lines) l;
  if jsonb_array_length(v_bad) > 0 then
    raise exception 'unavailable or invalid lines' using errcode = 'CK015', detail = v_bad::text;
  end if;

  -- stage 13 · delivery items leave only by delivery and alone; vitrine
  -- items only by pickup; made-to-order items either way.
  v_channel := public.order_channel(v_lines);
  if v_channel = 'misto' then
    raise exception 'delivery items go alone' using errcode = 'CK017', detail = 'misto';
  elsif v_channel = 'delivery' and v_fulfillment <> 'entrega' then
    raise exception 'delivery items need delivery' using errcode = 'CK017', detail = 'entrega';
  elsif v_channel = 'retirada' and v_fulfillment <> 'retirada' then
    raise exception 'vitrine items are picked up' using errcode = 'CK017', detail = 'retirada';
  end if;
  if v_channel = 'delivery' and v_street is null then
    raise exception 'street is required' using errcode = 'CK011', detail = 'delivery_street';
  end if;

  -- schedule ----------------------------------------------------------------
  select max((l ->> 'lead_time_hours')::integer) filter (where l ->> 'type' not in ('vitrine', 'vitrine_kg')) -- stage 10
    into v_max_lead from jsonb_array_elements(v_lines) l;

  -- stage 14 (split checkout): ready-now items and made-to-order items are
  -- two orders; made-to-order delivery is the store's own car, from one store,
  -- with the fee from the settings table and the km of the quote.
  if p_split then
    if v_max_lead is not null and exists (
         select 1 from jsonb_array_elements(v_lines) l where l ->> 'type' in ('vitrine', 'vitrine_kg')) then
      raise exception 'ready-now and made-to-order are separate orders' using errcode = 'CK017', detail = 'separar';
    end if;
    if v_fulfillment = 'entrega' and v_street is null then
      raise exception 'street is required' using errcode = 'CK011', detail = 'delivery_street';
    end if;
    if v_max_lead is not null and v_fulfillment = 'entrega' then
      select own_delivery_store_id into v_own_store from public.settings where id = 1;
      if v_own_store is not null and v_own_store <> p_store_id then
        raise exception 'made-to-order delivery leaves from another store' using errcode = 'CK018';
      end if;
      v_own := true;
      v_fee := public.own_delivery_fee(v_km);
    end if;
  end if;

  if v_max_lead is not null then
    begin
      v_scheduled := (p_customer ->> 'scheduled_for')::timestamptz;
    exception when others then
      v_scheduled := null;
    end;
    if v_scheduled is null
       or v_scheduled < now() + make_interval(hours => v_max_lead)
       or not public.store_open_at(p_store_id, v_scheduled) then
      raise exception 'invalid schedule' using errcode = 'CK013';
    end if;
  end if;

  -- reserve vitrine stock (row locks; product order avoids deadlocks) ---------
  for v_row in
    select (l ->> 'product_id')::uuid as product_id, sum((l ->> 'qty')::integer)::integer as qty
    from jsonb_array_elements(v_lines) l
    where l ->> 'type' = 'vitrine'
    group by 1
    order by 1
  loop
    update public.stock
    set quantity = quantity - v_row.qty
    where product_id = v_row.product_id and store_id = p_store_id and quantity >= v_row.qty
    returning quantity into v_after;

    if found then
      v_reserved := v_reserved || jsonb_build_object('product_id', v_row.product_id, 'qty', v_row.qty, 'after', v_after);
    else
      v_out := v_out || to_jsonb(v_row.product_id::text);
    end if;
  end loop;

  if jsonb_array_length(v_out) > 0 then
    -- Raising rolls back the reservations already made in this call.
    raise exception 'out of stock' using errcode = 'CK010', detail = v_out::text;
  end if;

  -- persist -------------------------------------------------------------------
  insert into public.orders (
    store_id, status, expires_at, customer_name, customer_whatsapp, customer_tax_id, notes,
    fulfillment, delivery_address, scheduled_for, subtotal_cents, has_made_to_order,
    delivery_street, delivery_number, delivery_complement, delivery_district, delivery_reference,
    delivery_fee_cents, delivery_quote_id, checkout_id, delivery_km, own_delivery
  )
  values (
    p_store_id, 'novo',
    now() + make_interval(mins => (select reservation_minutes from public.settings where id = 1)),
    v_name, v_whatsapp, v_tax_id, v_notes, v_fulfillment, v_address, v_scheduled,
    (select sum((l ->> 'total_cents')::integer) from jsonb_array_elements(v_lines) l),
    v_max_lead is not null,
    v_street, v_number, v_complement, v_district, v_reference,
    v_fee, case when v_fee is not null then v_quote_id end, p_checkout_id,
    case when v_own then v_km end, v_own
  )
  returning * into v_order;

  insert into public.order_items
    (order_id, product_id, name_snapshot, type, qty, unit_price_cents, total_cents, options, position, piece_id)
  select v_order.id,
         (l ->> 'product_id')::uuid,
         l ->> 'name',
         (l ->> 'type')::public.product_type,
         (l ->> 'qty')::integer,
         (l ->> 'unit_price_cents')::integer,
         (l ->> 'total_cents')::integer,
         l -> 'options',
         (l ->> 'index')::integer,
         (l ->> 'piece_id')::uuid
  from jsonb_array_elements(v_lines) l;

  -- stage 10: reserve the weighed pieces (id order avoids deadlocks). The
  -- status check in the UPDATE settles races: only one order gets a piece.
  for v_row in
    select (l ->> 'piece_id')::uuid as piece_id, l ->> 'product_id' as product_id
    from jsonb_array_elements(v_lines) l
    where l ->> 'type' = 'vitrine_kg'
    order by 1
  loop
    update public.showcase_pieces
    set status = 'reservado', order_id = v_order.id
    where id = v_row.piece_id and store_id = p_store_id and status = 'disponivel'
    returning * into v_piece;

    if found then
      perform public.piece_log(v_piece, 'reserva', -1, v_order.id, 'Pedido ' || v_order.code);
    else
      v_out := v_out || to_jsonb(v_row.product_id);
    end if;
  end loop;

  if jsonb_array_length(v_out) > 0 then
    raise exception 'out of stock' using errcode = 'CK010', detail = v_out::text;
  end if;

  insert into public.stock_movements
    (product_id, store_id, delta, reason, order_id, quantity_after, actor_name)
  select (r ->> 'product_id')::uuid, p_store_id, -(r ->> 'qty')::integer, 'reserva', v_order.id,
         (r ->> 'after')::integer, 'Pedido ' || v_order.code
  from jsonb_array_elements(v_reserved) r;

  return jsonb_build_object('code', v_order.code, 'token', v_order.public_token);
end;
$$;


create or replace function public.create_order(p_store_id uuid, p_customer jsonb, p_items jsonb)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select public.place_order(p_store_id, p_customer, p_items, null, false);
$$;

-- create_checkout: 1 or 2 parts {store_id, items, fulfillment, scheduled_for,
-- delivery_quote_id}, sharing the customer. Two parts are one ready-now and
-- one made-to-order. All or nothing; an error says its part in the hint
-- ("part:0").
create function public.create_checkout(p_customer jsonb, p_parts jsonb)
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
        (p_customer - 'fulfillment' - 'scheduled_for' - 'delivery_quote_id' - 'delivery_address')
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
    v_index := v_index + 1;
  end loop;

  if v_checkout is not null
     and (select count(distinct has_made_to_order) from public.orders where checkout_id = v_checkout) <> 2 then
    raise exception 'one ready-now part and one made-to-order part' using errcode = 'CK017', detail = 'misto';
  end if;

  return jsonb_build_object('orders', v_orders);
end;
$$;

-- payments ------------------------------------------------------------------------

-- Same as stage 12, without the made-to-order exclusion (spec 14, D8).
create or replace function public.online_payment_eligible(p_order public.orders, p_store public.stores)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_store.payment_handle is not null
     and p_order.status = 'novo'
     and (p_order.fulfillment = 'retirada' or p_order.delivery_fee_cents is not null)
     and p_order.total_cents >= 100
     and p_order.payment_status is distinct from 'pago'
     and p_order.payment_status is distinct from 'conferir';
$$;

-- Same as stage 12, plus: the parts of the same checkout and store that can
-- pay now go in one link. The lead is the part with the lowest code; its id is
-- the order_nsu and its code + token the return address.
create or replace function public.begin_online_payment(p_code text, p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_store public.stores;
  v_lead public.orders;
  v_members uuid[];
  v_group boolean;
  v_until timestamptz;
begin
  perform public.expire_orders();

  select * into v_order from public.orders
  where code = p_code and public_token = p_token
  for update;
  if v_order.id is null then
    raise exception 'order not found' using errcode = 'P0002';
  end if;
  select * into v_store from public.stores where id = v_order.store_id;

  if v_order.payment_status in ('pago', 'conferir') then
    raise exception 'order already paid' using errcode = 'CK041';
  end if;
  if v_store.payment_handle is null then
    raise exception 'store has no payment account' using errcode = 'CK042';
  end if;
  if v_order.fulfillment = 'entrega' and v_order.delivery_fee_cents is null then
    raise exception 'delivery fee to be agreed on WhatsApp' using errcode = 'CK045';
  end if;
  if v_order.status <> 'novo' or v_order.total_cents < 100 then
    raise exception 'order does not take payments' using errcode = 'CK040';
  end if;

  select array_agg(o.id order by o.code) into v_members
  from public.orders o
  where o.id = v_order.id
     or (v_order.checkout_id is not null
         and o.checkout_id = v_order.checkout_id
         and o.store_id = v_order.store_id
         and public.online_payment_eligible(o, v_store));
  perform 1 from public.orders where id = any(v_members) order by id for update;
  v_group := array_length(v_members, 1) > 1;
  select * into v_lead from public.orders where id = v_members[1];

  if v_lead.payment_status = 'aguardando_pagamento'
     and v_lead.payment_valid_until > now() + interval '2 minutes'
     and v_lead.payment_handle = v_store.payment_handle
     and not exists (
       select 1 from public.orders o
       where o.id = any(v_members)
         and (o.payment_status is distinct from 'aguardando_pagamento'
              or o.payment_valid_until is distinct from v_lead.payment_valid_until
              or o.amount_cents is distinct from o.total_cents
              or o.payment_lead_id is distinct from case when v_group then v_lead.id end))
     and not exists (select 1 from public.orders o where o.payment_lead_id = v_lead.id and o.id <> all(v_members)) then
    v_until := v_lead.payment_valid_until;
  else
    if (select count(*) from public.payment_events
        where order_id = v_lead.id and source = 'checkout' and kind = 'link_created') >= 5 then
      raise exception 'too many payment links' using errcode = 'CK043';
    end if;
    v_until := date_trunc('second', now()) + interval '60 minutes';
    -- Parts that were paid with this lead before and are not in the set now
    -- pay alone from here on.
    update public.orders set payment_lead_id = null
    where payment_lead_id = any(v_members) and id <> all(v_members);
    update public.orders
    set payment_status = 'aguardando_pagamento',
        payment_handle = v_store.payment_handle,
        amount_cents = total_cents,
        payment_valid_until = v_until,
        checkout_url = null,
        invoice_slug = null,
        payment_note = null,
        payment_lead_id = case when v_group then v_lead.id end,
        expires_at = greatest(expires_at, v_until + interval '5 minutes')
    where id = any(v_members);
    select * into v_lead from public.orders where id = v_lead.id;
  end if;

  return jsonb_build_object(
    'order_id', v_lead.id,
    'code', v_lead.code,
    'token', v_lead.public_token,
    'codes', (select jsonb_agg(code order by code) from public.orders where id = any(v_members)),
    'handle', v_lead.payment_handle,
    'amount_cents', (select sum(amount_cents) from public.orders where id = any(v_members)),
    'valid_until', v_until,
    'checkout_url', v_lead.checkout_url,
    'customer_name', v_lead.customer_name,
    'customer_whatsapp', v_lead.customer_whatsapp,
    'delivery_fee_cents', (select nullif(sum(delivery_fee_cents) filter (where fulfillment = 'entrega'), 0)
                           from public.orders where id = any(v_members)),
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'name', i.name_snapshot, 'type', i.type, 'qty', i.qty,
               'unit_price_cents', i.unit_price_cents, 'total_cents', i.total_cents, 'options', i.options)
             order by o.code, i.position), '[]'::jsonb)
      from public.order_items i
      join public.orders o on o.id = i.order_id
      where o.id = any(v_members)
    )
  );
end;
$$;

-- Same as stage 12, for the lead and the parts paid with it.
create or replace function public.attach_payment_link(
  p_order_id uuid,
  p_valid_until timestamptz,
  p_checkout_url text,
  p_invoice_slug text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.orders
  set checkout_url = p_checkout_url,
      invoice_slug = coalesce(p_invoice_slug, invoice_slug)
  where (id = p_order_id or payment_lead_id = p_order_id)
    and payment_status = 'aguardando_pagamento'
    and payment_valid_until = p_valid_until;
  return exists (
    select 1 from public.orders
    where id = p_order_id and checkout_url = p_checkout_url and payment_valid_until = p_valid_until
  );
end;
$$;

-- Same as stage 12, for a group: the amount is checked against the sum of the
-- parts, every part is paid (paid_amount_cents of each part = its own amount;
-- installment interest stays on the lead), and a problem in any part sends
-- the whole group to "conferir". An order already paid (alone or in a group)
-- that receives another payment goes to "conferir" too.
create or replace function public.settle_online_payment(
  p_order_id uuid,
  p_transaction_nsu text,
  p_invoice_slug text,
  p_amount_cents integer,
  p_paid_amount_cents integer,
  p_installments integer,
  p_capture_method text,
  p_receipt_url text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_member public.orders;
  v_owner uuid;
  v_method text := case when p_capture_method in ('credit_card', 'pix') then p_capture_method end;
  v_receipt text := case when p_receipt_url ~ '^https://' and char_length(p_receipt_url) <= 500 then p_receipt_url end;
  v_installments integer := case when p_installments between 1 and 12 then p_installments end;
  v_members uuid[];
  v_expected integer;
  v_others integer;
  v_match boolean;
  v_note text;
  v_reserved boolean;
begin
  if p_transaction_nsu is null or btrim(p_transaction_nsu) = '' then
    raise exception 'transaction_nsu is required' using errcode = 'CK011', detail = 'transaction_nsu';
  end if;

  select id into v_owner from public.orders where transaction_nsu = p_transaction_nsu;
  if v_owner is not null and v_owner <> p_order_id then
    return jsonb_build_object('action', 'ignore');
  end if;

  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then
    return jsonb_build_object('action', 'ignore');
  end if;

  if v_order.payment_lead_id = v_order.id then
    select array_agg(id order by id) into v_members from public.orders where payment_lead_id = v_order.id;
    perform 1 from public.orders where id = any(v_members) order by id for update;
  else
    v_members := array[v_order.id];
  end if;

  if v_order.transaction_nsu = p_transaction_nsu then
    -- Same transaction again: only fill a receipt that was missing.
    if v_receipt is not null then
      update public.orders set receipt_url = v_receipt where id = any(v_members) and receipt_url is null;
    end if;
    return jsonb_build_object('action', 'duplicate', 'status', v_order.payment_status);
  end if;

  if v_order.transaction_nsu is not null or v_order.paid_at is not null then
    -- A second payment for the same order (another link): keep the first one.
    update public.orders
    set payment_status = 'conferir',
        payment_note = left(format('Segundo pagamento recebido (transação %s, %s centavos): devolver pelo app InfinitePay',
                                   p_transaction_nsu, p_amount_cents), 300)
    where id = v_order.id;
    return jsonb_build_object('action', 'review', 'reason', 'second_payment');
  end if;

  select sum(amount_cents), sum(amount_cents) filter (where id <> v_order.id)
    into v_expected, v_others
  from public.orders where id = any(v_members);
  if exists (select 1 from public.orders where id = any(v_members) and amount_cents is null) then
    v_expected := null;
  end if;
  v_match := v_expected is not null and p_amount_cents = v_expected;

  -- The transaction is kept whole on the lead. Only when the amount fits are
  -- the other parts paid too, each with its own amount.
  update public.orders
  set transaction_nsu = p_transaction_nsu,
      invoice_slug = coalesce(p_invoice_slug, invoice_slug),
      capture_method = v_method,
      installments = v_installments,
      paid_amount_cents = case when v_match and p_paid_amount_cents is not null
                               then p_paid_amount_cents - coalesce(v_others, 0) else p_paid_amount_cents end,
      receipt_url = v_receipt,
      paid_at = now()
  where id = v_order.id;

  if exists (select 1 from public.orders where id = any(v_members) and id <> v_order.id and paid_at is not null) then
    v_note := 'Parte do pedido já estava paga: conferir e devolver pelo app InfinitePay';
    v_members := array[v_order.id];
  elsif not v_match then
    v_note := format('Valor confirmado %s centavos; o pedido cobra %s', p_amount_cents, coalesce(v_expected::text, '?'));
  else
    update public.orders
    set invoice_slug = coalesce(p_invoice_slug, invoice_slug),
        capture_method = v_method,
        installments = v_installments,
        paid_amount_cents = amount_cents,
        receipt_url = v_receipt,
        paid_at = now()
    where id = any(v_members) and id <> v_order.id;
  end if;

  if v_note is null then
    for v_member in select * from public.orders where id = any(v_members) order by id loop
      if v_member.status = 'cancelado' then
        v_note := format('Pedido %s cancelado antes do pagamento: devolver pelo app InfinitePay', v_member.code);
        exit;
      elsif v_member.status = 'expirado' then
        -- Reserve again (savepoint): out of stock rolls back only this block.
        begin
          perform public.reserve_order_again(v_member, 'reserva', 'Pagamento ' || v_member.code);
          update public.orders set status = 'novo', expires_at = null where id = v_member.id;
          v_reserved := true;
        exception when sqlstate 'CK010' then
          v_reserved := false;
        end;
        if not v_reserved then
          v_note := format('Reserva do pedido %s expirada sem estoque: devolver pelo app InfinitePay', v_member.code);
          exit;
        end if;
      end if;
    end loop;
  end if;

  if v_note is not null then
    update public.orders
    set payment_status = 'conferir', payment_note = left(v_note, 300),
        -- money arrived: keep the reservation until someone checks it
        expires_at = case when status = 'novo' then null else expires_at end
    where id = any(v_members);
    return jsonb_build_object('action', 'review', 'reason', v_note);
  end if;

  -- A paid order no longer expires; the team still confirms it (spec 12, D4).
  update public.orders
  set payment_status = 'pago', payment_note = null, expires_at = null
  where id = any(v_members);
  return jsonb_build_object('action', 'ok');
end;
$$;

-- public order page -----------------------------------------------------------------

-- Stage 11, plus the km of the own delivery (stage 14).
create or replace function public.get_order_delivery(p_code text, p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'delivery_fee_cents', o.delivery_fee_cents,
    'total_cents', o.total_cents,
    'delivery_km', o.delivery_km,
    'own_delivery', o.own_delivery
  )
  from public.orders o
  where o.code = p_code and o.public_token = p_token;
$$;

-- Same as stage 12, plus the other part of the checkout and the parts paid together.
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

-- Same as stage 06, plus online_cents (charged through the site, paid) in the
-- totals and per store. Same keys as the Stripe version, so the panel and the
-- integration tests keep working.

-- grants ------------------------------------------------------------------------------------

revoke execute on function public.own_delivery_fee(numeric) from public, anon, authenticated;
revoke execute on function public.place_order(uuid, jsonb, jsonb, uuid, boolean) from public, anon, authenticated;
revoke execute on function public.create_checkout(jsonb, jsonb) from public;
grant execute on function public.own_delivery_fee(numeric) to service_role;
grant execute on function public.create_checkout(jsonb, jsonb) to anon, authenticated, service_role;
-- create_order, the payment functions, get_order_public and get_order_delivery
-- keep their grants (create or replace).
