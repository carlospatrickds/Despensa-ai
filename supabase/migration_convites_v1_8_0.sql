-- Convites para a residência (v1.8.0). Pode ser repetida; não altera dados existentes.
-- O código é de uso único, vale 7 dias e só o resumo (hash) dele fica gravado.
create table if not exists public.household_invites (
 id uuid primary key default gen_random_uuid(),
 household_id uuid not null references public.households(id) on delete cascade,
 code_hash text not null unique,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 used_at timestamptz,
 used_by uuid references auth.users(id) on delete set null
);
create index if not exists idx_household_invites_household on public.household_invites(household_id);
-- Sem políticas: a tabela só é acessada pelas funções abaixo.
alter table public.household_invites enable row level security;
revoke all on public.household_invites from public, anon, authenticated;

create or replace function public.invite_code_hash(p_code text)
returns text language sql immutable set search_path = ''
as $$ select encode(sha256(convert_to(regexp_replace(upper(coalesce(p_code,'')),'[^A-Z0-9]','','g'),'UTF8')),'hex') $$;

create or replace function public.is_household_owner(hid uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.household_members m where m.household_id=hid and m.user_id=auth.uid() and m.role='owner') $$;

-- Cria um convite novo e cancela os anteriores que ninguém usou.
create or replace function public.create_household_invite(p_household_id uuid)
returns json language plpgsql security definer set search_path = ''
as $$
declare
 v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
 v_bytes bytea := uuid_send(gen_random_uuid());
 v_code text := '';
 v_expires timestamptz := now() + interval '7 days';
 i integer;
begin
 if not public.is_household_owner(p_household_id) then
  raise exception 'Só quem criou a residência pode convidar.';
 end if;
 -- Os bytes 6 e 8 do uuid têm bits fixos; ficam de fora.
 foreach i in array array[0,1,2,3,4,5,10,11,12,13] loop
  v_code := v_code || substr(v_alphabet, (get_byte(v_bytes,i) & 31) + 1, 1);
 end loop;
 delete from public.household_invites where household_id=p_household_id and used_at is null;
 insert into public.household_invites(household_id,code_hash,created_by,expires_at)
 values (p_household_id, public.invite_code_hash(v_code), auth.uid(), v_expires);
 return json_build_object('code', substr(v_code,1,5)||'-'||substr(v_code,6), 'expires_at', v_expires);
end;
$$;

-- Usada pela função de servidor antes de criar a conta de quem foi convidado.
create or replace function public.check_household_invite(p_code text)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.household_invites where code_hash=public.invite_code_hash(p_code) and used_at is null and expires_at>now()) $$;

create or replace function public.redeem_household_invite(p_code text, p_user_id uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare v_invite public.household_invites%rowtype; v_name text;
begin
 if p_user_id is null then raise exception 'Entre na sua conta para usar o convite.'; end if;
 select * into v_invite from public.household_invites
  where code_hash=public.invite_code_hash(p_code) and used_at is null and expires_at>now() for update;
 if not found then raise exception 'Convite inválido, vencido ou já usado. Peça um novo.'; end if;
 -- O app trabalha com uma residência por login.
 if exists(select 1 from public.household_members where user_id=p_user_id) then
  raise exception 'Esta conta já participa de uma residência.';
 end if;
 insert into public.household_members(household_id,user_id,role) values (v_invite.household_id,p_user_id,'member');
 update public.household_invites set used_at=now(), used_by=p_user_id where id=v_invite.id;
 select name into v_name from public.households where id=v_invite.household_id;
 return v_name;
end;
$$;

create or replace function public.accept_household_invite(p_code text)
returns text language sql security definer set search_path = ''
as $$ select public.redeem_household_invite(p_code, auth.uid()) $$;

create or replace function public.list_household_members(p_household_id uuid)
returns table(user_id uuid, email text, role text, is_me boolean)
language sql stable security definer set search_path = ''
as $$
 select m.user_id, u.email::text, m.role, m.user_id=auth.uid()
 from public.household_members m join auth.users u on u.id=m.user_id
 where m.household_id=p_household_id and public.is_household_member(p_household_id)
 order by (m.role='owner') desc, u.email
$$;

-- Tira o acesso de um membro. As compras que ele lançou continuam na residência.
create or replace function public.remove_household_member(p_household_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
 if not public.is_household_owner(p_household_id) then raise exception 'Só quem criou a residência pode remover pessoas.'; end if;
 delete from public.household_members where household_id=p_household_id and user_id=p_user_id and role='member';
 if not found then raise exception 'Pessoa não encontrada nesta residência.'; end if;
end;
$$;

revoke all on function public.invite_code_hash(text), public.is_household_owner(uuid), public.create_household_invite(uuid), public.check_household_invite(text),
 public.redeem_household_invite(text,uuid), public.accept_household_invite(text), public.list_household_members(uuid), public.remove_household_member(uuid,uuid)
 from public, anon, authenticated;
grant execute on function public.create_household_invite(uuid), public.accept_household_invite(text),
 public.list_household_members(uuid), public.remove_household_member(uuid,uuid) to authenticated;
grant execute on function public.check_household_invite(text), public.redeem_household_invite(text,uuid) to service_role;
