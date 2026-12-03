-- Stores that do not take made-to-order orders (pedido no Claude Code em
-- 2026-12-03): Loja 3 (Jeribá) sells only the vitrine and the delivery menu.
-- The column is on a table anon already reads (public reads active stores),
-- so no new grant is needed.

alter table public.stores
  add column accepts_made_to_order boolean not null default true;

update public.stores set accepts_made_to_order = false where slug = 'cake67-jeriba';

-- Any made-to-order order (site, split checkout or a store change in the
-- panel) is refused at a store that does not take them.
create function public.check_store_made_to_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.has_made_to_order
     and not exists (select 1 from public.stores where id = new.store_id and accepts_made_to_order) then
    raise exception 'store does not take made-to-order' using errcode = 'CK019';
  end if;
  return new;
end;
$$;

revoke execute on function public.check_store_made_to_order() from public, anon, authenticated;

create trigger check_store_made_to_order
  before insert or update of store_id, has_made_to_order on public.orders
  for each row execute function public.check_store_made_to_order();
