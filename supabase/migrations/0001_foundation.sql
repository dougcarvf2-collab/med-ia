-- MED.IA · Etapa 04 · Fundação
-- Multi-tenant: toda tabela de negócio carrega organization_id e tem RLS.
-- Escritas sensíveis (organizações, vínculos, auditoria) só pelo servidor (service_role),
-- depois de checar permissão no código. O cliente (authenticated) só lê.

create extension if not exists pgcrypto;

create type public.app_role as enum ('owner', 'admin', 'attendant');

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  plan text not null default 'start' check (plan in ('start', 'professional')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  is_super_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id);

create table public.products (
  key text primary key,
  name text not null
);
insert into public.products (key, name) values ('medical', 'MED.IA Medical'), ('sdr', 'MED.IA SDR');

create table public.organization_products (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  product_key text not null references public.products (key),
  enabled boolean not null default true,
  primary key (organization_id, product_key)
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  organization_id uuid references public.organizations (id) on delete set null,
  actor_id uuid,
  action text not null,
  entity text,
  entity_id text,
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_logs_org_idx on public.audit_logs (organization_id, created_at desc);

-- Perfil criado junto com o usuário do Auth.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Funções de apoio às políticas (security definer evita recursão de RLS).
create function public.is_super_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_super_admin from public.profiles p where p.id = auth.uid()), false)
$$;

create function public.is_member(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    join public.organizations o on o.id = m.organization_id
    where m.organization_id = org and m.user_id = auth.uid() and o.status = 'active')
$$;

create function public.has_org_role(org uuid, roles public.app_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.memberships m
    join public.organizations o on o.id = m.organization_id
    where m.organization_id = org and m.user_id = auth.uid()
      and o.status = 'active' and m.role = any (roles))
$$;

-- Limite de usuários por plano (Start = 2, Professional = 5).
create function public.seat_limit(plan text) returns int
language sql immutable as $$ select case plan when 'start' then 2 else 5 end $$;

create function public.enforce_seat_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p text; n int;
begin
  select plan into p from public.organizations where id = new.organization_id;
  select count(*) into n from public.memberships where organization_id = new.organization_id;
  if n >= public.seat_limit(p) then
    raise exception 'seat_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger memberships_seat_limit before insert on public.memberships
  for each row execute function public.enforce_seat_limit();

-- Criação atômica de organização (só o servidor chama, com service_role).
create function public.create_organization(org_name text, org_plan text, owner uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare org uuid;
begin
  insert into public.organizations (name, plan) values (org_name, org_plan) returning id into org;
  insert into public.organization_products (organization_id, product_key) values (org, 'medical');
  insert into public.memberships (organization_id, user_id, role) values (org, owner, 'owner');
  return org;
end $$;
revoke all on function public.create_organization(text, text, uuid) from public, anon, authenticated;
grant execute on function public.create_organization(text, text, uuid) to service_role;

-- RLS
alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.memberships enable row level security;
alter table public.products enable row level security;
alter table public.organization_products enable row level security;
alter table public.audit_logs enable row level security;

revoke all on all tables in schema public from anon;
revoke insert, update, delete on all tables in schema public from authenticated;
grant update (full_name) on public.profiles to authenticated;
grant update (name) on public.organizations to authenticated;

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_super_admin()
         or exists (select 1 from public.memberships a join public.memberships b
                    on a.organization_id = b.organization_id
                    where a.user_id = auth.uid() and b.user_id = profiles.id));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy orgs_select on public.organizations for select to authenticated
  using (public.is_member(id) or public.is_super_admin());
create policy orgs_update on public.organizations for update to authenticated
  using (public.has_org_role(id, array['owner', 'admin']::public.app_role[]))
  with check (public.has_org_role(id, array['owner', 'admin']::public.app_role[]));

create policy memberships_select on public.memberships for select to authenticated
  using (public.is_member(organization_id) or public.is_super_admin());

create policy products_select on public.products for select to authenticated using (true);

create policy org_products_select on public.organization_products for select to authenticated
  using (public.is_member(organization_id) or public.is_super_admin());

create policy audit_select on public.audit_logs for select to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']::public.app_role[]) or public.is_super_admin());
