-- Despensa-ai v0.9.4 — observação da compra e exclusão de compra
-- Revise e execute no SQL Editor do projeto do Despensa. Não altera nem apaga dados existentes.
begin;

-- 1. A view passa a respeitar as regras de acesso (RLS) de quem consulta. Repetir não causa efeito.
alter view public.stock_balances set (security_invoker = true);

-- 2. Observação digitada no formulário de compra.
alter table public.purchases add column if not exists note text;

-- 3. Exclui uma compra, seus itens e as entradas de estoque em uma única transação.
create or replace function public.delete_purchase_with_stock(p_purchase_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_household_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  select household_id into v_household_id from public.purchases where id = p_purchase_id for update;
  if v_household_id is null or not public.is_household_member(v_household_id) then
    raise exception 'Compra não encontrada.' using errcode = '42501';
  end if;
  delete from public.stock_movements m
   using public.purchase_items i
   where m.purchase_item_id = i.id and i.purchase_id = p_purchase_id;
  delete from public.purchases where id = p_purchase_id; -- os itens saem em cascata
end;
$$;
revoke all on function public.delete_purchase_with_stock(uuid) from public, anon;
grant execute on function public.delete_purchase_with_stock(uuid) to authenticated;

commit;
