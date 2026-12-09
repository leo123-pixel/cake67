-- Stage 20 · Natal preorder (AD-036).
--
-- Seasonal products (stage 18, AD-033) were ready-now only: when a store ran
-- out, the customer could not order. Now a seasonal product may also be
-- ordered for a date, at any store that sells it, by pickup or by Juma
-- delivery. A preorder is made for the order: it never reserves nor returns
-- stock. The Jeribá store, which takes no made-to-order cakes (AD-024),
-- takes Natal preorders.
--
-- Applied BEFORE the deploy. The site in production never sends "preorder",
-- so every function keeps its behavior for it: the lines it sends get
-- preorder = false, the stock functions skip only preorder lines, and the
-- trigger lets through only orders flagged seasonal_preorder.

-- structure ---------------------------------------------------------------------

alter table public.products
  add column preorder boolean not null default false,
  add constraint preorder_is_seasonal check (not preorder or seasonal);

comment on column public.products.preorder is
  'Stage 20 (AD-036): seasonal product that may also be ordered for a date (lead_time_hours ahead), without stock.';

alter table public.order_items
  add column preorder boolean not null default false;

comment on column public.order_items.preorder is
  'Stage 20 (AD-036): seasonal product ordered for a date; it reserved no stock, so none goes back.';

alter table public.orders
  add column seasonal_preorder boolean not null default false;

comment on column public.orders.seasonal_preorder is
  'Stage 20 (AD-036): made-to-order part made only of Natal preorders (Juma delivery; allowed at a store without made-to-order).';

-- The Natal 2026 chocotones take preorders, 24 h ahead (Leonardo, 2026-12-09).
update public.products
set preorder = true, lead_time_hours = 24
where seasonal;

-- lines ---------------------------------------------------------------------------
-- Same as stage 10, changed only where marked "stage 20": a line may carry
-- "preorder": true, valid only for a seasonal product that takes preorders.

create or replace function public.evaluate_order_lines(p_store_id uuid, p_items jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_index integer := 0;
  v_product public.products;
  v_qty integer;
  v_weight numeric;
  v_format text;
  v_message text;
  v_addons jsonb;
  v_addon_total integer;
  v_unit integer;
  v_total integer;
  v_options jsonb;
  v_problem text;
  v_problem_text text;
  v_lines jsonb := '[]'::jsonb;
  v_demand jsonb := '{}'::jsonb;
  v_line jsonb;
  v_available integer;
  v_result jsonb := '[]'::jsonb;
  -- stage 10
  v_piece public.showcase_pieces;
  v_seen_pieces jsonb := '[]'::jsonb;
  v_preorder boolean; -- stage 20
begin
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'items must be an array' using errcode = 'CK011', detail = 'items';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_index := v_index + 1;
    v_problem := null;
    v_problem_text := null;
    v_options := '{}'::jsonb;
    v_unit := 0;
    v_total := 0;
    v_product := null;
    v_piece := null;
    v_preorder := coalesce(v_item ->> 'preorder', '') = 'true';

    if coalesce(v_item ->> 'product_id', '') ~ '^[0-9a-f-]{36}$' then
      select * into v_product from public.products where id = (v_item ->> 'product_id')::uuid;
    end if;
    v_qty := case when coalesce(v_item ->> 'qty', '') ~ '^\d{1,5}$' then (v_item ->> 'qty')::integer end;

    if v_product.id is null
       or not v_product.active
       or v_product.price_pending
       or (cardinality(v_product.store_ids) > 0 and not p_store_id = any(v_product.store_ids)) then
      v_problem := 'indisponivel';
      v_problem_text := 'Indisponível nesta loja';
    elsif v_preorder then
      -- stage 20: a seasonal product ordered for a date. It is made for the
      -- order, so the store's stock is not counted.
      if v_product.type <> 'vitrine' or not v_product.seasonal or not v_product.preorder then
        v_problem := 'invalido'; v_problem_text := 'Este produto não aceita encomenda';
      elsif v_qty is null or v_qty not between 1 and 10 then
        v_problem := 'invalido'; v_problem_text := 'Quantidade entre 1 e 10';
      else
        v_unit := v_product.price_cents;
        v_total := v_unit * v_qty;
      end if;
    elsif v_product.type = 'vitrine' then
      if v_qty is null or v_qty not between 1 and 10 then
        v_problem := 'invalido'; v_problem_text := 'Quantidade entre 1 e 10';
      else
        v_unit := v_product.price_cents;
        v_total := v_unit * v_qty;
        v_demand := jsonb_set(v_demand, array[v_product.id::text],
          to_jsonb(coalesce((v_demand ->> v_product.id::text)::integer, 0) + v_qty));
      end if;
    elsif v_product.type = 'vitrine_kg' then
      -- stage 10: one weighed piece per line, priced by its weight.
      if coalesce(v_item ->> 'piece_id', '') ~ '^[0-9a-f-]{36}$' then
        select * into v_piece from public.showcase_pieces
        where id = (v_item ->> 'piece_id')::uuid and product_id = v_product.id and store_id = p_store_id;
      end if;

      if v_piece.id is null then
        v_problem := 'indisponivel'; v_problem_text := 'Indisponível nesta loja';
      elsif v_qty is distinct from 1 or v_seen_pieces ? v_piece.id::text then
        v_problem := 'invalido'; v_problem_text := 'Este bolo já está no pedido';
      elsif v_piece.status <> 'disponivel' then
        v_problem := 'esgotado'; v_problem_text := 'Esse bolo acabou de ser reservado, escolha outro peso';
      else
        v_unit := round(v_product.price_cents * v_piece.weight_g / 1000.0)::integer;
        v_total := v_unit;
        v_options := jsonb_build_object('piece_id', v_piece.id, 'weight_g', v_piece.weight_g);
      end if;
      if v_piece.id is not null then
        v_seen_pieces := v_seen_pieces || to_jsonb(v_piece.id::text);
      end if;
    elsif v_product.type = 'bolo_kg' then
      v_weight := case when coalesce(v_item ->> 'weight_kg', '') ~ '^\d{1,2}(\.\d)?$' then (v_item ->> 'weight_kg')::numeric end;
      v_format := v_item ->> 'format';
      v_message := left(btrim(coalesce(v_item ->> 'message', '')), 61);

      select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'price_cents', a.price_cents) order by a.sort), '[]'::jsonb),
             coalesce(sum(a.price_cents), 0)
        into v_addons, v_addon_total
      from public.addons a
      join public.product_addons pa on pa.addon_id = a.id and pa.product_id = v_product.id
      where a.active
        and a.id::text in (select jsonb_array_elements_text(coalesce(v_item -> 'addon_ids', '[]'::jsonb)));

      if v_qty is null or v_qty not between 1 and 5 then
        v_problem := 'invalido'; v_problem_text := 'Quantidade entre 1 e 5';
      elsif v_weight is null or not v_weight = any(v_product.weights_kg) then
        v_problem := 'invalido'; v_problem_text := 'Peso não oferecido';
      elsif v_format is null or not v_format = any(v_product.formats) then
        v_problem := 'invalido'; v_problem_text := 'Formato não oferecido';
      elsif jsonb_array_length(v_addons) <> jsonb_array_length(coalesce(v_item -> 'addon_ids', '[]'::jsonb)) then
        v_problem := 'invalido'; v_problem_text := 'Adicional não disponível para este bolo';
      elsif length(v_message) > 60 then
        v_problem := 'invalido'; v_problem_text := 'Frase com mais de 60 caracteres';
      else
        v_unit := round(v_product.price_cents * v_weight)::integer + v_addon_total;
        v_total := v_unit * v_qty;
        v_options := jsonb_build_object('weight_kg', v_weight, 'format', v_format, 'addons', v_addons,
                                        'message', nullif(v_message, ''));
      end if;
    elsif v_product.type = 'cento' then
      if v_qty is null or v_qty < v_product.min_qty or v_qty > 2000
         or (v_qty - v_product.min_qty) % v_product.step_qty <> 0 then
        v_problem := 'invalido';
        v_problem_text := format('A partir de %s, de %s em %s', v_product.min_qty, v_product.step_qty, v_product.step_qty);
      else
        v_unit := v_product.price_cents;
        v_total := round(v_product.price_cents * v_qty / 100.0)::integer;
      end if;
    else -- kit
      if v_qty is null or v_qty not between 1 and 20 then
        v_problem := 'invalido'; v_problem_text := 'Quantidade entre 1 e 20';
      else
        v_unit := v_product.price_cents;
        v_total := v_unit * v_qty;
        v_options := jsonb_build_object('kit_contents', v_product.kit_contents);
      end if;
    end if;

    v_lines := v_lines || jsonb_build_object(
      'index', v_index,
      'product_id', v_product.id,
      'name', coalesce(v_product.name, 'Produto indisponível'),
      'type', v_product.type,
      'qty', coalesce(v_qty, 0),
      'unit_price_cents', v_unit,
      'total_cents', v_total,
      'options', v_options,
      'lead_time_hours', case when v_preorder then coalesce(v_product.lead_time_hours, 0) -- stage 20
                              when v_product.type in ('vitrine', 'vitrine_kg') then 0 -- stage 10
                              else coalesce(v_product.lead_time_hours, 0) end,
      'piece_id', v_piece.id,
      'preorder', v_preorder, -- stage 20
      'problem', v_problem,
      'problem_text', v_problem_text
    );
  end loop;

  -- Second pass: vitrine demand per product against the store's stock.
  for v_line in select value from jsonb_array_elements(v_lines) loop
    if v_line ->> 'problem' is null and v_line ->> 'type' = 'vitrine' and not (v_line ->> 'preorder')::boolean then
      select quantity into v_available
      from public.stock
      where product_id = (v_line ->> 'product_id')::uuid and store_id = p_store_id;

      if (v_demand ->> (v_line ->> 'product_id'))::integer > 10 then
        v_line := v_line || '{"problem": "invalido", "problem_text": "Máximo de 10 por item"}'::jsonb;
      elsif coalesce(v_available, 0) < (v_demand ->> (v_line ->> 'product_id'))::integer then
        v_line := v_line || jsonb_build_object(
          'problem', 'esgotado',
          'problem_text', case when coalesce(v_available, 0) = 0 then 'Acabou nesta loja'
                               else format('Só temos %s nesta loja', least(v_available, 10)) end);
      end if;
    end if;
    v_result := v_result || v_line;
  end loop;

  return v_result;
end;
$$;

-- Same as stage 13, plus Natal preorders count as made-to-order.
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

  select max((l ->> 'lead_time_hours')::integer) filter (where l ->> 'type' not in ('vitrine', 'vitrine_kg') -- stage 10
                                                    or coalesce((l ->> 'preorder')::boolean, false)) -- stage 20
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

-- orders --------------------------------------------------------------------------
-- Same as stage 14, changed only where marked "stage 20".
create or replace function public.place_order(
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
  -- stage 20
  v_preorder boolean;
  v_regular_made boolean;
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

  -- stage 20 · a Natal preorder (seasonal products ordered for a date) is an
  -- order of its own: never with ready-now items, nor with cakes, cento or
  -- kits, which leave by the store's own car.
  select coalesce(bool_or(coalesce((l ->> 'preorder')::boolean, false)), false),
         coalesce(bool_or(l ->> 'type' not in ('vitrine', 'vitrine_kg')), false)
    into v_preorder, v_regular_made
  from jsonb_array_elements(v_lines) l;
  if v_preorder and v_regular_made then
    raise exception 'natal preorders go alone' using errcode = 'CK017', detail = 'misto';
  end if;
  if v_preorder and exists (
       select 1 from jsonb_array_elements(v_lines) l
       where l ->> 'type' in ('vitrine', 'vitrine_kg') and not coalesce((l ->> 'preorder')::boolean, false)) then
    raise exception 'ready-now and made-to-order are separate orders' using errcode = 'CK017', detail = 'separar';
  end if;

  -- schedule ----------------------------------------------------------------
  select max((l ->> 'lead_time_hours')::integer) filter (where l ->> 'type' not in ('vitrine', 'vitrine_kg') -- stage 10
                                                    or coalesce((l ->> 'preorder')::boolean, false)) -- stage 20
    into v_max_lead from jsonb_array_elements(v_lines) l;

  -- stage 14 (split checkout): ready-now items and made-to-order items are
  -- two orders; made-to-order delivery is the store's own car, from one store,
  -- with the fee from the settings table and the km of the quote.
  if p_split then
    if v_max_lead is not null and exists (
         select 1 from jsonb_array_elements(v_lines) l
         where l ->> 'type' in ('vitrine', 'vitrine_kg') and not coalesce((l ->> 'preorder')::boolean, false)) then
      raise exception 'ready-now and made-to-order are separate orders' using errcode = 'CK017', detail = 'separar';
    end if;
    if v_fulfillment = 'entrega' and v_street is null then
      raise exception 'street is required' using errcode = 'CK011', detail = 'delivery_street';
    end if;
    -- stage 20: a Natal preorder leaves by Juma from its own store, with the
    -- fee of the stored quote, like the delivery menu.
    if v_max_lead is not null and v_fulfillment = 'entrega' and not v_preorder then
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
    where l ->> 'type' = 'vitrine' and not coalesce((l ->> 'preorder')::boolean, false) -- stage 20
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
    delivery_fee_cents, delivery_quote_id, checkout_id, delivery_km, own_delivery,
    seasonal_preorder
  )
  values (
    p_store_id, 'novo',
    now() + make_interval(mins => (select reservation_minutes from public.settings where id = 1)),
    v_name, v_whatsapp, v_tax_id, v_notes, v_fulfillment, v_address, v_scheduled,
    (select sum((l ->> 'total_cents')::integer) from jsonb_array_elements(v_lines) l),
    v_max_lead is not null,
    v_street, v_number, v_complement, v_district, v_reference,
    v_fee, case when v_fee is not null then v_quote_id end, p_checkout_id,
    case when v_own then v_km end, v_own,
    v_preorder
  )
  returning * into v_order;

  insert into public.order_items
    (order_id, product_id, name_snapshot, type, qty, unit_price_cents, total_cents, options, position, piece_id, preorder)
  select v_order.id,
         (l ->> 'product_id')::uuid,
         l ->> 'name',
         (l ->> 'type')::public.product_type,
         (l ->> 'qty')::integer,
         (l ->> 'unit_price_cents')::integer,
         (l ->> 'total_cents')::integer,
         l -> 'options',
         (l ->> 'index')::integer,
         (l ->> 'piece_id')::uuid,
         coalesce((l ->> 'preorder')::boolean, false)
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

-- stock ---------------------------------------------------------------------------
-- Same as the InfinitePay stage (expire_orders, cancel_order) and the first
-- online payment (reserve_order_again): preorder lines reserved no stock, so
-- they are neither returned nor reserved again.

create or replace function public.expire_orders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_item record;
  v_after integer;
  v_count integer := 0;
begin
  update public.orders
  set payment_status = 'expirado'
  where payment_status = 'aguardando_pagamento' and payment_valid_until <= now();

  for v_order in
    select id, code, store_id
    from public.orders
    where status = 'novo' and expires_at <= now()
    order by created_at
    for update skip locked
  loop
    update public.orders
    set status = 'expirado',
        payment_status = case when payment_status = 'aguardando_pagamento' then 'expirado' else payment_status end
    where id = v_order.id;

    for v_item in
      select product_id, sum(qty)::integer as qty
      from public.order_items
      where order_id = v_order.id and type = 'vitrine' and product_id is not null and not preorder
      group by product_id
      order by product_id
    loop
      update public.stock
      set quantity = quantity + v_item.qty
      where product_id = v_item.product_id and store_id = v_order.store_id
      returning quantity into v_after;

      if found then
        insert into public.stock_movements
          (product_id, store_id, delta, reason, order_id, quantity_after, actor_name)
        values
          (v_item.product_id, v_order.store_id, v_item.qty, 'devolucao', v_order.id, v_after,
           'Expiração ' || v_order.code);
      end if;
    end loop;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

create or replace function public.cancel_order(p_order_id uuid, p_from public.order_status, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders := public.order_lock(p_order_id, p_from);
  v_reason text := left(btrim(coalesce(p_reason, '')), 200);
  v_item record;
  v_after integer;
begin
  if p_from not in ('novo', 'confirmado', 'em_producao', 'pronto') then
    raise exception 'cannot cancel a % order', p_from using errcode = 'CK021';
  end if;
  if v_reason = '' then
    raise exception 'reason is required' using errcode = 'CK011', detail = 'reason';
  end if;

  for v_item in
    select product_id, sum(qty)::integer as qty
    from public.order_items
    where order_id = p_order_id and type = 'vitrine' and product_id is not null and not preorder
    group by product_id
    order by product_id
  loop
    update public.stock
    set quantity = quantity + v_item.qty
    where product_id = v_item.product_id and store_id = v_order.store_id
    returning quantity into v_after;

    if found then
      insert into public.stock_movements
        (product_id, store_id, delta, reason, order_id, user_id, quantity_after, actor_name)
      values
        (v_item.product_id, v_order.store_id, v_item.qty, 'devolucao', p_order_id, auth.uid(), v_after,
         coalesce((select name from public.staff where user_id = auth.uid()), 'Sistema'));
    end if;
  end loop;

  update public.orders
  set status = 'cancelado', cancelled_at = now(), cancel_reason = v_reason,
      handled_by = auth.uid(), expires_at = null,
      payment_status = case when payment_status in ('aguardando_pagamento', 'expirado') then 'cancelado'
                            else payment_status end
  where id = p_order_id;
end;
$$;

create or replace function public.reserve_order_again(p_order public.orders, p_reason public.stock_reason, p_actor text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item record;
  v_after integer;
  v_out jsonb := '[]'::jsonb;
begin
  for v_item in
    select product_id, sum(qty)::integer as qty
    from public.order_items
    where order_id = p_order.id and type = 'vitrine' and product_id is not null and not preorder
    group by product_id
    order by product_id
  loop
    update public.stock
    set quantity = quantity - v_item.qty
    where product_id = v_item.product_id and store_id = p_order.store_id and quantity >= v_item.qty
    returning quantity into v_after;

    if found then
      insert into public.stock_movements
        (product_id, store_id, delta, reason, order_id, user_id, quantity_after, actor_name)
      values
        (v_item.product_id, p_order.store_id, -v_item.qty, p_reason, p_order.id, auth.uid(), v_after, p_actor);
    else
      v_out := v_out || to_jsonb(v_item.product_id::text);
    end if;
  end loop;

  if jsonb_array_length(v_out) > 0 then
    raise exception 'out of stock' using errcode = 'CK010', detail = v_out::text;
  end if;
end;
$$;

-- A store without made-to-order (AD-024) still takes Natal preorders.
create or replace function public.check_store_made_to_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.has_made_to_order
     and not new.seasonal_preorder -- stage 20
     and not exists (select 1 from public.stores where id = new.store_id and accepts_made_to_order) then
    raise exception 'store does not take made-to-order' using errcode = 'CK019';
  end if;
  return new;
end;
$$;

-- courier ---------------------------------------------------------------------------
-- Same as stage 15, plus: a Natal preorder delivered by Juma may call a courier
-- from the panel (other made-to-order deliveries go by the store car).
create or replace function public.courier_call_begin(p_order_id uuid, p_retry_uncertain boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_store public.stores;
  v_attempt smallint;
  v_call public.courier_calls;
begin
  -- Locks the order, checks the store (42501) and the status (CK020).
  v_order := public.order_lock(p_order_id, 'pronto');

  if v_order.fulfillment <> 'entrega' or (v_order.has_made_to_order and not v_order.seasonal_preorder) or v_order.own_delivery then
    raise exception 'not a Juma delivery' using errcode = 'CK051';
  end if;
  if v_order.delivery_street is null or v_order.delivery_number is null or v_order.delivery_district is null then
    raise exception 'order has no delivery address fields' using errcode = 'CK057';
  end if;

  select * into v_store from public.stores where id = v_order.store_id;
  if v_store.address_street is null or v_store.address_number is null
     or v_store.address_district is null or v_store.delivery_category_id is null then
    raise exception 'store not set up for Juma' using errcode = 'CK052';
  end if;

  if exists (select 1 from public.courier_calls where order_id = v_order.id and state = 'incerta') then
    if not p_retry_uncertain then
      raise exception 'last call has an unknown result' using errcode = 'CK053';
    end if;
    update public.courier_calls
      set state = 'conferir', error = coalesce(error, 'chamada de novo pela equipe sem resposta da Juma')
      where order_id = v_order.id and state = 'incerta';
  end if;

  if exists (select 1 from public.courier_calls where order_id = v_order.id and state in ('abrindo', 'ativa')) then
    raise exception 'courier already called' using errcode = 'CK054';
  end if;

  select coalesce(max(attempt), 0) + 1 into v_attempt from public.courier_calls where order_id = v_order.id;

  insert into public.courier_calls (order_id, store_id, attempt, external_id, requested_by, requested_by_name)
  values (
    v_order.id,
    v_order.store_id,
    v_attempt,
    v_order.code || case when v_attempt > 1 then '-' || v_attempt else '' end,
    auth.uid(),
    coalesce(public.staff_name(), 'Equipe')
  )
  returning * into v_call;

  return jsonb_build_object(
    'call_id', v_call.id,
    'external_id', v_call.external_id,
    'order_code', v_order.code,
    'store', jsonb_build_object(
      'street', v_store.address_street,
      'number', v_store.address_number,
      'district', v_store.address_district,
      'category_id', v_store.delivery_category_id
    ),
    'customer', jsonb_build_object('name', v_order.customer_name, 'whatsapp', v_order.customer_whatsapp),
    'delivery', jsonb_build_object(
      'street', v_order.delivery_street,
      'number', v_order.delivery_number,
      'complement', v_order.delivery_complement,
      'district', v_order.delivery_district,
      'reference', v_order.delivery_reference
    )
  );
end;
$$;
