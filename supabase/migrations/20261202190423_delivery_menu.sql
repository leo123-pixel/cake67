-- Stage 13 · delivery menu (AD-022).
--
-- Categories of kind 'delivery' hold products of type 'vitrine' (unit price,
-- stock per store, same reservation rules) that are only sold for delivery.
-- The vitrine stays pickup only. create_order enforces it from the lines:
--   delivery items  -> fulfillment 'entrega', alone in the order
--   vitrine items   -> fulfillment 'retirada'
--   made-to-order   -> either, as before
-- quote_order tells the checkout the same thing, so it shows one option.

-- channel of an order, from evaluated lines ----------------------------------

create function public.order_channel(p_lines jsonb)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when bool_or(c.kind = 'delivery') and bool_or(c.kind is distinct from 'delivery') then 'misto'
           when bool_or(c.kind = 'delivery') then 'delivery'
           when bool_or(c.kind = 'vitrine') then 'retirada'
           else 'livre'
         end
  from jsonb_array_elements(p_lines) l
  left join public.products p
    on p.id = case when coalesce(l ->> 'product_id', '') ~ '^[0-9a-f-]{36}$' then (l ->> 'product_id')::uuid end
  left join public.categories c on c.id = p.category_id;
$$;

-- quote_order: same as stage 10, plus the channel --------------------------------

create or replace function public.quote_order(p_store_id uuid, p_items jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_lines jsonb;
  v_store_active boolean;
  v_max_lead integer;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 30 then
    raise exception 'too many lines' using errcode = 'CK011', detail = 'items';
  end if;

  select active into v_store_active from public.stores where id = p_store_id;
  v_lines := public.evaluate_order_lines(p_store_id, p_items);

  select max((l ->> 'lead_time_hours')::integer) filter (where l ->> 'type' not in ('vitrine', 'vitrine_kg')) -- stage 10
    into v_max_lead
  from jsonb_array_elements(v_lines) l;

  return jsonb_build_object(
    'store_available', coalesce(v_store_active, false),
    'lines', v_lines,
    'subtotal_cents', (select coalesce(sum((l ->> 'total_cents')::integer), 0)
                       from jsonb_array_elements(v_lines) l where l ->> 'problem' is null),
    'has_made_to_order', v_max_lead is not null,
    'earliest_schedule', case when v_max_lead is not null then now() + make_interval(hours => v_max_lead) end,
    'reservation_minutes', (select reservation_minutes from public.settings where id = 1),
    'channel', public.order_channel(v_lines) -- stage 13
  );
end;
$$;

-- create_order: same as stage 11, plus the channel check -------------------------

create or replace function public.create_order(p_store_id uuid, p_customer jsonb, p_items jsonb)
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
        select q.fee_cents into v_fee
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
  if (select count(*) from public.orders where customer_whatsapp = v_whatsapp and status = 'novo') >= 2 then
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
    delivery_fee_cents, delivery_quote_id
  )
  values (
    p_store_id, 'novo',
    now() + make_interval(mins => (select reservation_minutes from public.settings where id = 1)),
    v_name, v_whatsapp, v_tax_id, v_notes, v_fulfillment, v_address, v_scheduled,
    (select sum((l ->> 'total_cents')::integer) from jsonb_array_elements(v_lines) l),
    v_max_lead is not null,
    v_street, v_number, v_complement, v_district, v_reference,
    v_fee, case when v_fee is not null then v_quote_id end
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

-- grants ------------------------------------------------------------------------------------

revoke execute on function public.order_channel(jsonb) from public, anon, authenticated;
-- quote_order and create_order keep their grants (create or replace).
