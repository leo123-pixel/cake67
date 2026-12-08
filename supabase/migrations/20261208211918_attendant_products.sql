-- Stage 16 (AD-031): an attendant with "Pode cadastrar produtos" manages the
-- products sold only in their own store. Admin policies do not change; these
-- add to them. Deleting stays admin-only (delete_product checks is_admin).

alter table public.staff
  add column can_manage_products boolean not null default false;

comment on column public.staff.can_manage_products is
  'Attendant may create and edit products sold only in their store (stage 16). Ignored for admins.';

-- Store of the active attendant allowed to manage products; null otherwise
-- (admins included: they go through the admin policies).
create function public.product_manager_store()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select store_id
  from public.staff
  where user_id = auth.uid()
    and active
    and role = 'atendente'
    and can_manage_products;
$$;

-- A product row the caller may hold: sold only in their store, and of a
-- made-to-order type only if that store takes orders in advance (AD-024).
create function public.can_hold_store_product(p_store_ids uuid[], p_type public.product_type)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    p_store_ids = array[s.id]
      and (p_type in ('vitrine', 'vitrine_kg') or s.accepts_made_to_order),
    false
  )
  from (select public.product_manager_store() as store_id) m
  left join public.stores s on s.id = m.store_id;
$$;

create function public.can_edit_store_product(p_product_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select public.can_hold_store_product(p.store_ids, p.type)
      from public.products p
      where p.id = p_product_id
    ),
    false
  );
$$;

-- Storage object of a product the caller may edit: products/<product id>/...
create function public.can_edit_product_file(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_id text := substring(p_name from '^products/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/');
begin
  if v_id is null then
    return false;
  end if;
  return public.can_edit_store_product(v_id::uuid);
end;
$$;

revoke execute on function public.product_manager_store() from public, anon;
revoke execute on function public.can_hold_store_product(uuid[], public.product_type) from public, anon;
revoke execute on function public.can_edit_store_product(uuid) from public, anon;
revoke execute on function public.can_edit_product_file(text) from public, anon;
grant execute on function public.product_manager_store() to authenticated;
grant execute on function public.can_hold_store_product(uuid[], public.product_type) to authenticated;
grant execute on function public.can_edit_store_product(uuid) to authenticated;
grant execute on function public.can_edit_product_file(text) to authenticated;

-- products: read, create and edit only rows of the own store. No delete.
create policy "store manager reads own store products" on public.products
  for select to authenticated
  using (store_ids = array[(select public.product_manager_store())]);

create policy "store manager creates own store products" on public.products
  for insert to authenticated
  with check (public.can_hold_store_product(store_ids, type));

create policy "store manager updates own store products" on public.products
  for update to authenticated
  using (store_ids = array[(select public.product_manager_store())])
  with check (public.can_hold_store_product(store_ids, type));

create policy "store manager manages own product images" on public.product_images
  for all to authenticated
  using (public.can_edit_store_product(product_id))
  with check (public.can_edit_store_product(product_id));

create policy "store manager manages own product addons" on public.product_addons
  for all to authenticated
  using (public.can_edit_store_product(product_id))
  with check (public.can_edit_store_product(product_id));

-- Photos: write only under products/<own product>/; listing the bucket (already
-- public) lets "Duplicar" copy seed photos.
create policy "store manager lists product photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'produtos' and (select public.product_manager_store()) is not null);

create policy "store manager uploads own product photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'produtos' and public.can_edit_product_file(name));

create policy "store manager updates own product photos" on storage.objects
  for update to authenticated
  using (bucket_id = 'produtos' and public.can_edit_product_file(name))
  with check (bucket_id = 'produtos' and public.can_edit_product_file(name));

create policy "store manager deletes own product photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'produtos' and public.can_edit_product_file(name));
