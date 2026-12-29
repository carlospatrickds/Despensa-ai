-- Despensa-ai v1.5.0: lista de compras da residência.
-- Só cria objetos novos; não altera compras, produtos nem estoque.
begin;

create table if not exists public.shopping_list_items (
 id uuid primary key default gen_random_uuid(),
 household_id uuid not null references public.households(id) on delete cascade,
 product_id uuid,
 name text not null check (char_length(btrim(name)) between 1 and 120),
 quantity numeric(14,3) check (quantity > 0),
 unit text check (unit in ('kg','g','L','ml','un')),
 source text not null default 'manual' check (source in ('manual','voice','stock')),
 needs_review boolean not null default false,
 checked boolean not null default false,
 created_by uuid default auth.uid(),
 created_at timestamptz not null default now(),
 foreign key (product_id, household_id) references public.products(id, household_id) on delete cascade
);
create unique index if not exists shopping_list_one_per_product on public.shopping_list_items(household_id, product_id) where product_id is not null;
create unique index if not exists shopping_list_one_per_name on public.shopping_list_items(household_id, lower(name)) where product_id is null;
create index if not exists shopping_list_product_fk on public.shopping_list_items(product_id, household_id);

alter table public.shopping_list_items enable row level security;
drop policy if exists shopping_list_member_access on public.shopping_list_items;
create policy shopping_list_member_access on public.shopping_list_items for all to authenticated
 using (public.is_household_member(household_id)) with check (public.is_household_member(household_id));
revoke all on public.shopping_list_items from anon;
grant select, insert, update, delete on public.shopping_list_items to authenticated;

-- Acabou ou chegou ao mínimo: entra na lista. Foi comprado: sai da lista.
create or replace function public.sync_shopping_list()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
 v_name text; v_min numeric; v_balance numeric;
begin
 select name, coalesce(min_stock, 0) into v_name, v_min from public.products
  where id = new.product_id and household_id = new.household_id and archived_at is null;
 if v_name is null then return null; end if;

 if new.movement_type = 'purchase' and new.quantity_delta > 0 then
  -- Nota antiga lançada depois não apaga um pedido mais novo.
  delete from public.shopping_list_items
   where household_id = new.household_id and product_id = new.product_id
     and (created_at at time zone 'America/Sao_Paulo')::date <= new.moved_at;
  return null;
 end if;

 select coalesce(sum(quantity_delta), 0) into v_balance from public.stock_movements
  where household_id = new.household_id and product_id = new.product_id;
 if new.quantity_delta < 0 and (v_balance <= 0 or (v_min > 0 and v_balance <= v_min)) then
  insert into public.shopping_list_items (household_id, product_id, name, source)
   values (new.household_id, new.product_id, coalesce(nullif(left(btrim(v_name), 120), ''), 'Produto'), 'stock')
   on conflict do nothing;
 elsif new.quantity_delta > 0 and v_balance > v_min then
  delete from public.shopping_list_items
   where household_id = new.household_id and product_id = new.product_id and source = 'stock';
 end if;
 return null;
end;
$$;
revoke all on function public.sync_shopping_list() from public, anon, authenticated;
drop trigger if exists stock_movements_shopping_list on public.stock_movements;
create trigger stock_movements_shopping_list after insert on public.stock_movements
 for each row execute function public.sync_shopping_list();

commit;
