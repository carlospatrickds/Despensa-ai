-- Despensa-ai v0.5.1
-- Registra compra, itens e entradas de estoque em uma única transação PostgreSQL.
-- Execute no SQL Editor do projeto Supabase antes de usar o aplicativo atualizado.

create or replace function public.register_purchase_with_stock(
  p_household_id uuid,
  p_market_name text,
  p_purchased_at date,
  p_invoice_total numeric,
  p_items jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_purchase_id uuid;
  v_item jsonb;
  v_item_id uuid;
  v_product_unit text;
  v_product_household uuid;
  v_quantity numeric;
  v_count numeric;
  v_content numeric;
  v_price numeric;
  v_line_total numeric;
  v_base_unit text;
  v_content_unit text;
  v_product_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Usuário não autenticado.' using errcode = '28000';
  end if;
  if not public.is_household_member(p_household_id) then
    raise exception 'Usuário não pertence a esta residência.' using errcode = '42501';
  end if;
  if nullif(trim(p_market_name), '') is null then
    raise exception 'Informe o estabelecimento.' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'A compra precisa conter ao menos um item.' using errcode = '22023';
  end if;
  if p_invoice_total is null or p_invoice_total < 0 then
    raise exception 'Total da nota inválido.' using errcode = '22023';
  end if;

  insert into public.purchases(household_id, market_name, purchased_at, invoice_total, ai_status, created_by)
  values (p_household_id, trim(p_market_name), p_purchased_at, p_invoice_total, 'manual', auth.uid())
  returning id into v_purchase_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_count := (v_item->>'package_count')::numeric;
    v_content := (v_item->>'content_per_package')::numeric;
    v_content_unit := v_item->>'content_unit';
    v_quantity := (v_item->>'normalized_quantity')::numeric;
    v_base_unit := v_item->>'base_unit';
    v_price := (v_item->>'unit_price')::numeric;
    v_line_total := (v_item->>'line_total')::numeric;

    if v_count <= 0 or v_content <= 0 or v_quantity <= 0 or v_price < 0 or v_line_total < 0 then
      raise exception 'Quantidade, conteúdo ou preço inválido.' using errcode = '22023';
    end if;

    select base_unit, household_id into v_product_unit, v_product_household
    from public.products where id = v_product_id;
    if not found or v_product_household <> p_household_id then
      raise exception 'Produto inexistente ou pertencente a outra residência.' using errcode = '23503';
    end if;
    if v_base_unit <> v_product_unit then
      raise exception 'Unidade-base incompatível com o cadastro do produto.' using errcode = '22023';
    end if;
    if v_content_unit not in ('kg','g','L','ml','un') then
      raise exception 'Unidade de conteúdo inválida.' using errcode = '22023';
    end if;

    insert into public.purchase_items(
      purchase_id, product_id, description_original, package_count,
      content_per_package, content_unit, normalized_quantity,
      base_unit, unit_price, line_total, reviewed
    ) values (
      v_purchase_id, v_product_id, v_item->>'description_original', v_count,
      v_content, v_content_unit, v_quantity,
      v_base_unit, v_price, v_line_total, coalesce((v_item->>'reviewed')::boolean, true)
    ) returning id into v_item_id;

    insert into public.stock_movements(
      household_id, product_id, purchase_item_id, movement_type,
      quantity_delta, unit, unit_cost, market_name, note, moved_at, created_by
    ) values (
      p_household_id, v_product_id, v_item_id, 'purchase',
      v_quantity, v_base_unit, v_price, trim(p_market_name),
      'Compra: ' || trim(p_market_name), p_purchased_at, auth.uid()
    );
  end loop;

  return v_purchase_id;
end;
$$;

grant execute on function public.register_purchase_with_stock(uuid, text, date, numeric, jsonb) to authenticated;
