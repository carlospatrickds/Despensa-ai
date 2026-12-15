-- Despensa-ai v0.8.3 — arquivamento e unificação segura do catálogo
-- Execute no Supabase SQL Editor antes de usar os novos controles do catálogo.

begin;

alter table public.products
  add column if not exists archived_at timestamptz,
  add column if not exists merged_into_id uuid references public.products(id);

create index if not exists idx_products_household_active
  on public.products(household_id, archived_at);

create or replace function public.merge_catalog_products(
  p_source_id uuid,
  p_target_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_source public.products%rowtype;
  v_target public.products%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Autenticação obrigatória.';
  end if;
  if p_source_id is null or p_target_id is null or p_source_id = p_target_id then
    raise exception 'Selecione dois produtos diferentes.';
  end if;

  select * into v_source
    from public.products
   where id = p_source_id
   for update;
  select * into v_target
    from public.products
   where id = p_target_id
   for update;

  if v_source.id is null or v_target.id is null then
    raise exception 'Produto de origem ou destino não encontrado.';
  end if;
  if v_source.household_id <> v_target.household_id then
    raise exception 'Não é permitido unificar produtos de residências diferentes.';
  end if;
  if not public.is_household_member(v_source.household_id) then
    raise exception 'Você não tem acesso a esta residência.';
  end if;
  if v_source.archived_at is not null or v_target.archived_at is not null then
    raise exception 'Somente produtos ativos podem ser unificados.';
  end if;
  if v_source.base_unit <> v_target.base_unit then
    raise exception 'Unidades-base incompatíveis. Corrija as unidades antes de unificar.';
  end if;

  -- Atualiza as chaves estrangeiras; registros e valores históricos permanecem intactos.
  update public.purchase_items
     set product_id = p_target_id
   where product_id = p_source_id;

  update public.stock_movements
     set product_id = p_target_id
   where product_id = p_source_id
     and household_id = v_source.household_id;

  -- O cadastro antigo permanece como trilha de auditoria, mas sai dos fluxos ativos.
  update public.products
     set archived_at = now(),
         merged_into_id = p_target_id
   where id = p_source_id;
end;
$$;

revoke all on function public.merge_catalog_products(uuid, uuid) from public;
grant execute on function public.merge_catalog_products(uuid, uuid) to authenticated;

commit;
