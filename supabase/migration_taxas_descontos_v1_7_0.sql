-- Despensa-ai v1.7.0 — taxas e descontos da compra (iFood e outros aplicativos)
-- Não altera nem apaga dados existentes. invoice_total continua sendo o valor realmente pago:
-- soma dos itens + fees - discount.
begin;

alter table public.purchases
  add column if not exists fees numeric not null default 0 check (fees >= 0),
  add column if not exists discount numeric not null default 0 check (discount >= 0);

-- Grava a compra, as taxas, o desconto e a observação em uma única transação.
-- Sem security definer: valem as regras de acesso (RLS) de quem chama.
create or replace function public.register_purchase_with_adjustments(
  p_household_id uuid, p_market_name text, p_purchased_at date, p_invoice_total numeric, p_items jsonb,
  p_fees numeric default 0, p_discount numeric default 0, p_note text default null)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_purchase_id uuid;
begin
  v_purchase_id := public.register_purchase_with_stock(p_household_id, p_market_name, p_purchased_at, p_invoice_total, p_items);
  update public.purchases
     set fees = coalesce(p_fees, 0), discount = coalesce(p_discount, 0), note = nullif(btrim(p_note), '')
   where id = v_purchase_id;
  return v_purchase_id;
end;
$$;
revoke all on function public.register_purchase_with_adjustments(uuid, text, date, numeric, jsonb, numeric, numeric, text) from public, anon;
grant execute on function public.register_purchase_with_adjustments(uuid, text, date, numeric, jsonb, numeric, numeric, text) to authenticated;

commit;
