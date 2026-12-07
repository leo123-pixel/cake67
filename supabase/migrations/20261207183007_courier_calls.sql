-- Stage 15 · call the Juma courier from the panel (AD-030).
-- One row per attempt to open a delivery at Juma (Machine, Entregas v2).
-- The rules (who, which order, one active call per order) live here; the
-- server only talks to Juma. What Juma answers (ids, driver, values, link) is
-- written only by the service role, through courier_call_record.
-- Additive only: safe to apply before the deploy.

-- states ---------------------------------------------------------------------

-- abrindo: request to Juma in flight · incerta: timeout or 500 code 0, Juma may
-- have opened it · ativa: Juma gave an id · the rest are final.
create type public.courier_call_state as enum (
  'abrindo', 'incerta', 'ativa', 'recusada', 'finalizada', 'cancelada', 'nao_atendida', 'conferir'
);

-- table ----------------------------------------------------------------------

create table public.courier_calls (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  store_id uuid not null references public.stores (id),
  attempt smallint not null check (attempt between 1 and 99),
  external_id text not null unique check (char_length(external_id) between 1 and 36),
  machine_id text check (machine_id ~ '^[0-9]{1,20}$'),
  state public.courier_call_state not null default 'abrindo',
  juma_status text check (char_length(juma_status) <= 4),
  juma_phase text check (char_length(juma_phase) <= 40),
  driver_name text check (char_length(driver_name) <= 120),
  driver_phone text check (char_length(driver_phone) <= 30),
  vehicle_plate text check (char_length(vehicle_plate) <= 12),
  vehicle_model text check (char_length(vehicle_model) <= 80),
  tracking_url text check (tracking_url ~ '^https://' and char_length(tracking_url) <= 500),
  estimated_cents integer check (estimated_cents between 0 and 100000),
  final_cents integer check (final_cents between 0 and 100000),
  final_km numeric(8, 2) check (final_km >= 0),
  cancelled_by text check (cancelled_by in ('loja', 'entregador', 'juma')),
  cancel_reason text check (char_length(cancel_reason) <= 200),
  error text check (char_length(error) <= 500),
  requested_by uuid references auth.users (id) on delete set null,
  requested_by_name text not null,
  cancelled_by_user uuid references auth.users (id) on delete set null,
  cancelled_by_name text,
  requested_at timestamptz not null default now(),
  accepted_at timestamptz,
  finished_at timestamptz,
  cancelled_at timestamptz,
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- States that only exist after Juma answered with an id.
  constraint courier_call_has_machine_id
    check (state not in ('ativa', 'finalizada', 'cancelada', 'nao_atendida') or machine_id is not null)
);

-- D6: at most one active call per order (also covers two tabs at once).
create unique index courier_calls_one_active_idx on public.courier_calls (order_id)
  where state in ('abrindo', 'incerta', 'ativa');
create index courier_calls_order_idx on public.courier_calls (order_id, attempt desc);

create trigger courier_calls_updated_at
  before update on public.courier_calls
  for each row execute function public.set_updated_at();

alter table public.courier_calls enable row level security;

-- Visible when the order is visible (orders RLS: admin or own store), like order_events.
create policy "staff reads courier calls of visible orders" on public.courier_calls
  for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));

grant select on public.courier_calls to authenticated;
grant all on public.courier_calls to service_role;

-- customer stage --------------------------------------------------------------

-- Juma status/fase -> what the customer sees. Mirrored in
-- lib/delivery/courier-status.ts; both are tested.
create function public.courier_stage(p_status text, p_phase text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_status = 'F' then 'entregue'
    when p_status in ('AC', 'E') then 'saiu'
    when p_status in ('A', 'AP', 'S') then 'a_caminho_loja'
    when p_status in ('C', 'N') then null
    else 'procurando'
  end;
$$;

-- open a call (staff session) -------------------------------------------------

-- Checks the order and reserves the call; returns what goes to Juma.
-- p_retry_uncertain: the team checked Juma's system and wants a new call even
-- though the last one has an unknown result (it becomes "conferir").
create function public.courier_call_begin(p_order_id uuid, p_retry_uncertain boolean default false)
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

  if v_order.fulfillment <> 'entrega' or v_order.has_made_to_order or v_order.own_delivery then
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

-- record what Juma answered (service role only) -------------------------------

-- Applies the keys present in p_patch (a key with null clears the column).
-- A final state never changes to another state; it may get new data.
-- actor_id: staff member who cancelled from the panel.
create function public.courier_call_record(p_call_id uuid, p_patch jsonb)
returns public.courier_calls
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_call public.courier_calls;
  v_state public.courier_call_state;
  v_actor uuid;
begin
  select * into v_call from public.courier_calls where id = p_call_id for update;
  if v_call.id is null then
    raise exception 'courier call not found' using errcode = 'P0002';
  end if;

  v_state := coalesce((p_patch ->> 'state')::public.courier_call_state, v_call.state);
  if v_state is distinct from v_call.state then
    if v_call.state in ('recusada', 'finalizada', 'cancelada', 'nao_atendida', 'conferir') then
      raise exception 'courier call is closed (%)', v_call.state using errcode = 'CK058';
    end if;
    if v_state = 'abrindo' then
      raise exception 'courier call cannot go back to abrindo' using errcode = 'CK058';
    end if;
  end if;

  v_actor := nullif(p_patch ->> 'actor_id', '')::uuid;

  update public.courier_calls c set
    state = v_state,
    machine_id = case when p_patch ? 'machine_id' then p_patch ->> 'machine_id' else c.machine_id end,
    juma_status = case when p_patch ? 'juma_status' then p_patch ->> 'juma_status' else c.juma_status end,
    juma_phase = case when p_patch ? 'juma_phase' then p_patch ->> 'juma_phase' else c.juma_phase end,
    driver_name = case when p_patch ? 'driver_name' then p_patch ->> 'driver_name' else c.driver_name end,
    driver_phone = case when p_patch ? 'driver_phone' then p_patch ->> 'driver_phone' else c.driver_phone end,
    vehicle_plate = case when p_patch ? 'vehicle_plate' then p_patch ->> 'vehicle_plate' else c.vehicle_plate end,
    vehicle_model = case when p_patch ? 'vehicle_model' then p_patch ->> 'vehicle_model' else c.vehicle_model end,
    tracking_url = case when p_patch ? 'tracking_url' then p_patch ->> 'tracking_url' else c.tracking_url end,
    estimated_cents = case when p_patch ? 'estimated_cents' then (p_patch ->> 'estimated_cents')::integer else c.estimated_cents end,
    final_cents = case when p_patch ? 'final_cents' then (p_patch ->> 'final_cents')::integer else c.final_cents end,
    final_km = case when p_patch ? 'final_km' then (p_patch ->> 'final_km')::numeric else c.final_km end,
    cancelled_by = case when p_patch ? 'cancelled_by' then p_patch ->> 'cancelled_by' else c.cancelled_by end,
    cancel_reason = case when p_patch ? 'cancel_reason' then p_patch ->> 'cancel_reason' else c.cancel_reason end,
    error = case when p_patch ? 'error' then left(p_patch ->> 'error', 500) else c.error end,
    accepted_at = case when p_patch ? 'accepted_at' then (p_patch ->> 'accepted_at')::timestamptz else c.accepted_at end,
    finished_at = case when p_patch ? 'finished_at' then (p_patch ->> 'finished_at')::timestamptz else c.finished_at end,
    cancelled_at = case when p_patch ? 'cancelled_at' then (p_patch ->> 'cancelled_at')::timestamptz else c.cancelled_at end,
    checked_at = case when p_patch ? 'checked_at' then (p_patch ->> 'checked_at')::timestamptz else c.checked_at end,
    cancelled_by_user = case when v_actor is not null then v_actor else c.cancelled_by_user end,
    cancelled_by_name = case
      when v_actor is not null then coalesce((select s.name from public.staff s where s.user_id = v_actor), 'Equipe')
      else c.cancelled_by_name
    end
  where c.id = p_call_id
  returning * into v_call;

  return v_call;
end;
$$;

-- check before cancelling (staff session) --------------------------------------

-- Changes nothing: the result of the cancellation is written by courier_call_record.
create function public.courier_call_cancel_check(p_call_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_call public.courier_calls;
  v_store_id uuid;
begin
  select c.* into v_call from public.courier_calls c where c.id = p_call_id;
  if v_call.id is null then
    raise exception 'courier call not found' using errcode = 'P0002';
  end if;
  select o.store_id into v_store_id from public.orders o where o.id = v_call.order_id;
  if not public.can_manage_store(v_store_id) then
    raise exception 'order belongs to another store' using errcode = '42501';
  end if;
  if v_call.state not in ('ativa', 'incerta') then
    raise exception 'courier call cannot be cancelled (%)', v_call.state using errcode = 'CK055';
  end if;
  return jsonb_build_object(
    'call_id', v_call.id,
    'order_id', v_call.order_id,
    'state', v_call.state,
    'machine_id', v_call.machine_id,
    'juma_status', v_call.juma_status,
    'accepted', v_call.accepted_at is not null or v_call.juma_status in ('A', 'AC', 'AP', 'S', 'E')
  );
end;
$$;

-- customer page ----------------------------------------------------------------

-- D11: only the stage and the tracking link, never the driver.
create function public.get_order_courier(p_code text, p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when c.state = 'ativa' and public.courier_stage(c.juma_status, c.juma_phase) is not null then
      jsonb_build_object(
        'stage', public.courier_stage(c.juma_status, c.juma_phase),
        'tracking_url', c.tracking_url,
        'updated_at', coalesce(c.checked_at, c.updated_at)
      )
    when c.state = 'finalizada' then
      jsonb_build_object('stage', 'entregue', 'tracking_url', null, 'updated_at', coalesce(c.finished_at, c.updated_at))
  end
  from public.orders o
  join lateral (
    select * from public.courier_calls cc where cc.order_id = o.id order by cc.attempt desc limit 1
  ) c on true
  where o.code = p_code and o.public_token = p_token;
$$;

-- guard on the order -----------------------------------------------------------

-- The panel cannot change store or address today; this keeps a future function
-- from doing it while a courier is on the way.
create function public.guard_courier_call()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (new.store_id, new.delivery_street, new.delivery_number, new.delivery_complement, new.delivery_district)
       is distinct from
     (old.store_id, old.delivery_street, old.delivery_number, old.delivery_complement, old.delivery_district)
     and exists (
       select 1 from public.courier_calls
       where order_id = old.id and state in ('abrindo', 'incerta', 'ativa')
     ) then
    raise exception 'order has an active courier call' using errcode = 'CK056';
  end if;
  return new;
end;
$$;

create trigger orders_guard_courier_call
  before update of store_id, delivery_street, delivery_number, delivery_complement, delivery_district on public.orders
  for each row execute function public.guard_courier_call();

-- grants -------------------------------------------------------------------------

revoke execute on function public.courier_stage(text, text) from public, anon, authenticated;
revoke execute on function public.guard_courier_call() from public, anon, authenticated;

revoke execute on function public.courier_call_begin(uuid, boolean) from public, anon;
grant execute on function public.courier_call_begin(uuid, boolean) to authenticated;

revoke execute on function public.courier_call_cancel_check(uuid) from public, anon;
grant execute on function public.courier_call_cancel_check(uuid) to authenticated;

revoke execute on function public.courier_call_record(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.courier_call_record(uuid, jsonb) to service_role;

revoke execute on function public.get_order_courier(text, text) from public;
grant execute on function public.get_order_courier(text, text) to anon, authenticated;

grant execute on function public.courier_stage(text, text) to service_role;
