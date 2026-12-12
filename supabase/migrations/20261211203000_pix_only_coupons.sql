-- Stage 22 · Pix-only coupons (AD-038).
--
-- A coupon may be marked "only on Pix". InfinitePay keeps the credit card on
-- every link (payment_methods_enabled can only turn Pix off), so the rule is
-- kept by InfinitePay itself: the link carries options.discounts.pix, a
-- percentage taken only when the customer pays with Pix.
--
-- So a Pix-only coupon does not lower the order total when the order is
-- placed. Its discount waits in orders.pix_discount_cents:
--   * paid on the site with Pix: the discount InfinitePay really took goes to
--     discount_cents (total and amount drop with it);
--   * paid on the site with card: no discount, and the coupon is released
--     (the use goes back);
--   * finished on WhatsApp: the panel, the comanda and the message show the
--     Pix price, and the team charges by the method.
--
-- Applied BEFORE the deploy. No coupon is Pix-only until the panel marks one,
-- so every order keeps the same total.

-- structure ---------------------------------------------------------------------

alter table public.coupons
  add column pix_only boolean not null default false;

comment on column public.coupons.pix_only is
  'Stage 22 (AD-038): the discount is given only when the order is paid with Pix.';

alter table public.orders
  add column pix_discount_cents integer not null default 0,
  add constraint pix_discount_within_subtotal check (pix_discount_cents between 0 and subtotal_cents),
  add constraint pix_discount_has_coupon check (pix_discount_cents = 0 or coupon_id is not null),
  add constraint one_kind_of_discount check (discount_cents = 0 or pix_discount_cents = 0);

comment on column public.orders.pix_discount_cents is
  'Stage 22 (AD-038): discount of a Pix-only coupon, not yet given. Moves to discount_cents when Pix is paid on the site.';

-- helpers -----------------------------------------------------------------------

-- Percentage for options.discounts.pix: the discount over the whole link
-- (InfinitePay takes it over the link amount, delivery fee included), with two
-- decimals. The Pix price never goes under R$ 1,00 (InfinitePay minimum).
-- Null = no Pix discount on the link.
create function public.pix_discount_percent(p_amount integer, p_discount integer)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when v > 0 then round(v, 2) end
  from (
    select case when coalesce(p_amount, 0) > 100 and coalesce(p_discount, 0) > 0
                then least(round(p_discount * 100.0 / p_amount, 2),
                           floor((p_amount - 100) * 10000.0 / p_amount) / 100)
           end as v
  ) x;
$$;

-- "R$ 1.234,56", for notes the team reads.
create function public.format_brl(p_cents integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'R$ ' || translate(to_char(p_cents / 100.0, 'FM999,999,990.00'), ',.', '.,');
$$;

-- coupons -----------------------------------------------------------------------

-- Same as stage 21, plus pix_only in the answer.
create or replace function public.quote_coupon(p_code text, p_parts jsonb)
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
         || jsonb_build_object('code', v_coupon.code, 'kind', v_coupon.kind, 'value', v_coupon.value,
                               'pix_only', v_coupon.pix_only);
end;
$$;

-- Same as stage 21, except that a Pix-only coupon keeps its discount in
-- pix_discount_cents (the total stays whole until Pix is paid).
create or replace function public.apply_coupon(p_code text, p_order_ids uuid[])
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
  v_discount integer;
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
    v_discount := (v_result -> 'parts' ->> (i - 1))::integer;
    update public.orders
    set coupon_id = v_coupon.id,
        coupon_code = v_coupon.code,
        discount_cents = case when v_coupon.pix_only then 0 else v_discount end,
        pix_discount_cents = case when v_coupon.pix_only then v_discount else 0 end
    where id = p_order_ids[i];
  end loop;
end;
$$;

-- payments ------------------------------------------------------------------------

-- Same as stage 14, plus: the Pix price (total minus the discount waiting for
-- Pix) must reach R$ 1,00 too, like the total. Below it the order is finished
-- on WhatsApp, as an order under R$ 1,00 already is (stage 21).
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
     and p_order.total_cents - p_order.pix_discount_cents >= 100
     and p_order.payment_status is distinct from 'pago'
     and p_order.payment_status is distinct from 'conferir';
$$;

-- Same as stage 14, plus the Pix discount of a Pix-only coupon (stage 22): the
-- percentage for options.discounts.pix over the amount of the link.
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
  if v_order.status <> 'novo' or v_order.total_cents < 100
     or v_order.total_cents - v_order.pix_discount_cents < 100 then -- stage 22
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
    -- stage 22
    'pix_discount_percent', (select public.pix_discount_percent(sum(amount_cents)::integer, sum(pix_discount_cents)::integer)
                             from public.orders where id = any(v_members)),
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

-- Same as stage 14, plus the Pix-only coupon (stage 22). With a discount
-- waiting in pix_discount_cents:
--   * Pix: the amount must be the link amount minus the Pix percentage (up to
--     2 cents apart, InfinitePay rounds on its own). payment_check may report
--     it in amount or in paid_amount, so either is taken. The discount really
--     taken goes to discount_cents, spread like the coupon.
--   * Pix at the full price: "conferir", to give the difference back.
--   * card: no discount, and the coupon is released (its use goes back).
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
  -- stage 22
  v_pix integer;
  v_percent numeric;
  v_target integer;
  v_charged integer;
  v_pix_full boolean := false;
  v_left integer;
  v_given integer := 0;
  v_share integer;
  v_count integer;
  v_index integer := 0;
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

  select sum(amount_cents), sum(amount_cents) filter (where id <> v_order.id), coalesce(sum(pix_discount_cents), 0)
    into v_expected, v_others, v_pix
  from public.orders where id = any(v_members);
  if exists (select 1 from public.orders where id = any(v_members) and amount_cents is null) then
    v_expected := null;
  end if;
  v_match := v_expected is not null and p_amount_cents = v_expected;

  -- stage 22: Pix with the discount of a Pix-only coupon on the link.
  if v_expected is not null and v_pix > 0 and v_method = 'pix' then
    v_percent := public.pix_discount_percent(v_expected, v_pix);
    if v_percent is not null then
      v_target := round(v_expected * (100 - v_percent) / 100)::integer;
      if p_paid_amount_cents is not null and abs(p_paid_amount_cents - v_target) <= 2 then
        v_charged := p_paid_amount_cents;
      elsif abs(p_amount_cents - v_target) <= 2 then
        v_charged := p_amount_cents;
      end if;
      v_pix_full := v_charged is null and v_match and coalesce(p_paid_amount_cents, p_amount_cents) = v_expected;
      v_match := v_charged is not null;
    end if;
  end if;

  -- The transaction is kept whole on the lead. Only when the amount fits are
  -- the other parts paid too, each with its own amount.
  update public.orders
  set transaction_nsu = p_transaction_nsu,
      invoice_slug = coalesce(p_invoice_slug, invoice_slug),
      capture_method = v_method,
      installments = v_installments,
      -- stage 22: with the Pix discount, each part gets its paid amount below
      paid_amount_cents = case when v_match and v_charged is null and p_paid_amount_cents is not null
                               then p_paid_amount_cents - coalesce(v_others, 0) else p_paid_amount_cents end,
      receipt_url = v_receipt,
      paid_at = now()
  where id = v_order.id;

  if exists (select 1 from public.orders where id = any(v_members) and id <> v_order.id and paid_at is not null) then
    v_note := 'Parte do pedido já estava paga: conferir e devolver pelo app InfinitePay';
    v_members := array[v_order.id];
  elsif v_pix_full then
    v_note := format('Pago no Pix sem o desconto do cupom %s: devolver %s pelo app InfinitePay',
                     v_order.coupon_code, public.format_brl(v_expected - v_target));
  elsif not v_match then
    v_note := format('Valor confirmado %s centavos; o pedido cobra %s', p_amount_cents,
                     coalesce(v_target::text, v_expected::text, '?'));
  else
    update public.orders
    set invoice_slug = coalesce(p_invoice_slug, invoice_slug),
        capture_method = v_method,
        installments = v_installments,
        paid_amount_cents = amount_cents,
        receipt_url = v_receipt,
        paid_at = now()
    where id = any(v_members) and id <> v_order.id;

    -- stage 22
    if v_pix > 0 and v_method = 'pix' then
      -- The discount InfinitePay took, spread by the coupon of each part; the
      -- part with the largest share takes the rounding. Pix has no interest,
      -- so each part paid its new amount.
      v_left := greatest(v_expected - coalesce(v_charged, v_expected), 0);
      v_count := cardinality(v_members);
      for v_member in select * from public.orders where id = any(v_members) order by pix_discount_cents, id loop
        v_index := v_index + 1;
        v_share := case when v_index < v_count
                        then round(v_left::numeric * v_member.pix_discount_cents / v_pix)::integer
                        else v_left - v_given end;
        v_share := least(greatest(v_share, 0), v_member.subtotal_cents);
        v_given := v_given + v_share;
        update public.orders
        set discount_cents = v_share,
            pix_discount_cents = 0,
            amount_cents = amount_cents - v_share,
            paid_amount_cents = amount_cents - v_share
        where id = v_member.id;
      end loop;
    elsif v_pix > 0 then
      -- Paid with card: the coupon was not used.
      update public.orders
      set coupon_id = null, coupon_code = null, pix_discount_cents = 0
      where id = any(v_members);
    end if;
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

-- public order ------------------------------------------------------------------
-- Same as stage 21, plus the discount waiting for Pix (stage 22), here and in
-- the other part of the checkout.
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
    -- stage 22
    'pix_discount_cents', v_order.pix_discount_cents,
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
               'pix_discount_cents', o.pix_discount_cents, -- stage 22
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

-- grants ------------------------------------------------------------------------
-- create or replace keeps the grants of quote_coupon, apply_coupon,
-- online_payment_eligible, begin_online_payment, settle_online_payment and
-- get_order_public.

revoke execute on function public.pix_discount_percent(integer, integer) from public, anon, authenticated;
revoke execute on function public.format_brl(integer) from public, anon, authenticated;
grant execute on function public.pix_discount_percent(integer, integer) to service_role;
grant execute on function public.format_brl(integer) to service_role;
