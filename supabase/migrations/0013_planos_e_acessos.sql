-- MED.IA · Planos Start, Premium e Alpha, contas com várias clínicas, papel Médico e admin master.
-- O papel novo é comparado como texto: valor novo de enum não pode ser usado na mesma transação que o cria.
alter type public.app_role add value if not exists 'doctor';

/* ---------- Contas: quem contrata ---------- */

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  plan text not null default 'start' check (plan in ('start', 'premium', 'alpha')),
  created_at timestamptz not null default now()
);

-- Alphas: abrem todas as clínicas da própria conta, e de nenhuma outra. Só vale enquanto a conta é Alpha.
create table public.account_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index account_members_account on public.account_members (account_id);

-- organizations.plan continua existindo, agora como cópia do plano da conta, mantida pelo banco.
alter table public.organizations drop constraint organizations_plan_check;
update public.organizations set plan = 'premium' where plan = 'professional';
alter table public.organizations
  add constraint organizations_plan_check check (plan in ('start', 'premium', 'alpha')),
  add column account_id uuid references public.accounts (id);
-- Cada clínica atual vira uma conta com o mesmo plano.
insert into public.accounts (id, name, plan) select id, name, plan from public.organizations;
update public.organizations set account_id = id;
alter table public.organizations alter column account_id set not null;
create index organizations_account on public.organizations (account_id);

create function public.organization_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.account_id is null then -- clínica sem conta informada ganha uma só dela
    insert into public.accounts (name, plan)
      values (new.name, case new.plan when 'professional' then 'premium' else new.plan end) returning id into new.account_id;
  end if;
  -- Segura a conta: duas clínicas criadas ao mesmo tempo não passam do limite.
  select plan into new.plan from public.accounts where id = new.account_id for no key update;
  if new.plan <> 'alpha' and new.status = 'active'
     and (tg_op = 'INSERT' or old.status <> 'active' or old.account_id <> new.account_id)
     and exists (select 1 from public.organizations o
                  where o.account_id = new.account_id and o.id <> new.id and o.status = 'active') then
    raise exception 'clinic_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger organizations_account_check before insert or update of account_id, plan, status on public.organizations
  for each row execute function public.organization_account();

/* ---------- Uma pessoa, uma clínica (várias, só pela conta Alpha) ---------- */

create unique index memberships_one_clinic on public.memberships (user_id);
drop index public.memberships_user_idx;

create function public.same_account_only() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_account uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  if tg_table_name = 'memberships' then
    select account_id into v_account from public.organizations where id = new.organization_id;
    if exists (select 1 from public.account_members a where a.user_id = new.user_id and a.account_id <> v_account) then
      raise exception 'user_in_other_account' using errcode = 'P0001';
    end if;
  elsif exists (select 1 from public.memberships m join public.organizations o on o.id = m.organization_id
                 where m.user_id = new.user_id and o.account_id <> new.account_id) then
    raise exception 'user_in_other_account' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger memberships_same_account before insert or update of user_id, organization_id on public.memberships
  for each row execute function public.same_account_only();
create trigger account_members_same_account before insert or update on public.account_members
  for each row execute function public.same_account_only();

-- Igual à 0001, agora segurando a clínica: dois convites ao mesmo tempo não passam do limite.
create or replace function public.enforce_seat_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p text; n int;
begin
  select plan into p from public.organizations where id = new.organization_id for no key update;
  select count(*) into n from public.memberships where organization_id = new.organization_id;
  if n >= public.seat_limit(p) then
    raise exception 'seat_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end $$;

/* ---------- Agentes de IA: só no Premium e no Alpha, até 2.000 respostas por clínica no mês ---------- */

update public.ai_settings set monthly_limit = 2000 where monthly_limit > 2000;
update public.ai_settings s set enabled = false from public.organizations o
 where o.id = s.organization_id and o.plan = 'start' and s.enabled;
alter table public.ai_settings drop constraint ai_settings_monthly_limit_check;
alter table public.ai_settings add constraint ai_settings_monthly_limit_check check (monthly_limit between 1 and 2000);

create function public.ai_needs_plan() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Segura a clínica: ligar a IA e baixar o plano ao mesmo tempo não deixa a IA ligada no Start.
  if (select plan from public.organizations where id = new.organization_id for share) = 'start' then
    raise exception 'plan_without_ai' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger ai_settings_plan before insert or update on public.ai_settings
  for each row when (new.enabled) execute function public.ai_needs_plan();

/* ---------- Admin master: entra em uma clínica com motivo, por 8 horas, e fica no histórico dela ---------- */

-- profiles.is_super_admin segue sendo a marca do admin master.
create table public.platform_access (
  user_id uuid not null references auth.users (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  reason text not null check (length(trim(reason)) between 5 and 300),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '8 hours',
  primary key (user_id, organization_id)
);

create function public.log_platform_access() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.audit_logs (organization_id, actor_id, action, entity, entity_id, meta)
    values (new.organization_id, new.user_id, 'organization.entered', 'organization', new.organization_id::text,
            jsonb_build_object('reason', new.reason));
  return null;
end $$;
create trigger platform_access_log after insert or update on public.platform_access
  for each row execute function public.log_platform_access();

/* ---------- Quem alcança a clínica ---------- */

-- Alpha da conta ou admin master com acesso em vigor. Chamada só pelas funções abaixo.
create function public.reaches_org(p_org uuid, p_account uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.account_members a join public.accounts c on c.id = a.account_id
                  where a.user_id = auth.uid() and a.account_id = p_account and c.plan = 'alpha')
      or (public.is_super_admin()
          and exists (select 1 from public.platform_access x
                       where x.user_id = auth.uid() and x.organization_id = p_org and x.expires_at > now()))
$$;

create or replace function public.is_member(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organizations o
     where o.id = org and o.status = 'active'
       and (exists (select 1 from public.memberships m where m.organization_id = o.id and m.user_id = auth.uid())
            or public.reaches_org(o.id, o.account_id)))
$$;

-- Alpha e admin master agem como responsável da clínica.
create or replace function public.has_org_role(org uuid, roles public.app_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organizations o
     where o.id = org and o.status = 'active'
       and (exists (select 1 from public.memberships m
                     where m.organization_id = o.id and m.user_id = auth.uid() and m.role = any (roles))
            or ('owner' = any (roles) and public.reaches_org(o.id, o.account_id))))
$$;

-- Quem alcança a clínica vê o nome da equipe dela, mesmo sem fazer parte (memberships já é limitada por RLS).
drop policy profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_super_admin()
         or exists (select 1 from public.memberships m where m.user_id = profiles.id));

alter table public.accounts enable row level security;
alter table public.account_members enable row level security;
alter table public.platform_access enable row level security;
revoke all on public.accounts, public.account_members, public.platform_access from anon, authenticated;
grant select on public.accounts, public.account_members, public.platform_access to authenticated;
grant select, insert, update, delete on public.accounts, public.account_members, public.platform_access to service_role;
create policy account_members_select on public.account_members for select to authenticated using (user_id = auth.uid());
create policy accounts_select on public.accounts for select to authenticated
  using (exists (select 1 from public.account_members a where a.account_id = accounts.id));
create policy platform_access_select on public.platform_access for select to authenticated using (user_id = auth.uid());

/* ---------- Médico: a própria agenda, as conversas em que é responsável e os contatos delas ---------- */

-- Clínica em que a pessoa é médica (nula para os demais).
create function public.my_doctor_org() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.organization_id from public.memberships m where m.user_id = auth.uid() and m.role::text = 'doctor'
$$;
create function public.doctor_has_conversation(p_conversation uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.conversations c where c.id = p_conversation and c.assignee_id = auth.uid())
$$;
create function public.doctor_has_contact(p_contact uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.conversations c where c.contact_id = p_contact and c.assignee_id = auth.uid())
      or exists (select 1 from public.appointments a where a.contact_id = p_contact and a.professional_id = auth.uid())
$$;
create index appointments_professional on public.appointments (professional_id, contact_id);

-- Políticas restritivas: somam-se às atuais, que não mudam. Para quem não é médico, a primeira parte já libera.
create policy conversations_doctor on public.conversations as restrictive for all to authenticated
  using ((select public.my_doctor_org()) is distinct from organization_id or assignee_id = auth.uid());
create policy messages_doctor on public.messages as restrictive for select to authenticated
  using ((select public.my_doctor_org()) is distinct from organization_id or public.doctor_has_conversation(conversation_id));
create policy scheduled_messages_doctor on public.scheduled_messages as restrictive for select to authenticated
  using ((select public.my_doctor_org()) is distinct from organization_id or public.doctor_has_conversation(conversation_id));
create policy ai_conversations_doctor on public.ai_conversations as restrictive for select to authenticated
  using ((select public.my_doctor_org()) is distinct from organization_id or public.doctor_has_conversation(conversation_id));
create policy ai_suggestions_doctor on public.ai_suggestions as restrictive for select to authenticated
  using ((select public.my_doctor_org()) is distinct from organization_id or public.doctor_has_conversation(conversation_id));

create policy appointments_doctor on public.appointments as restrictive for select to authenticated
  using ((select public.my_doctor_org()) is distinct from organization_id or professional_id = auth.uid());
create policy contacts_doctor on public.contacts as restrictive for select to authenticated
  using ((select public.my_doctor_org()) is distinct from organization_id or public.doctor_has_contact(id));
create policy contact_tags_doctor on public.contact_tags as restrictive for select to authenticated
  using ((select public.my_doctor_org()) is distinct from organization_id or public.doctor_has_contact(contact_id));
create policy contact_labels_doctor on public.contact_whatsapp_labels as restrictive for select to authenticated
  using ((select public.my_doctor_org()) is distinct from organization_id or public.doctor_has_contact(contact_id));
create policy contact_events_doctor on public.contact_events as restrictive for select to authenticated
  using ((select public.my_doctor_org()) is distinct from organization_id or public.doctor_has_contact(contact_id));

-- Médico consulta; quem cadastra, marca horário e etiqueta é a equipe.
do $$
declare t text;
begin
  foreach t in array array['appointments', 'contacts', 'contact_tags', 'contact_events', 'tags'] loop
    execute format('create policy %I on public.%I as restrictive for insert to authenticated
      with check ((select public.my_doctor_org()) is distinct from organization_id)', t || '_doctor_ins', t);
    execute format('create policy %I on public.%I as restrictive for update to authenticated
      using ((select public.my_doctor_org()) is distinct from organization_id)', t || '_doctor_upd', t);
    execute format('create policy %I on public.%I as restrictive for delete to authenticated
      using ((select public.my_doctor_org()) is distinct from organization_id)', t || '_doctor_del', t);
  end loop;
end $$;

/* ---------- Operações do servidor (service_role), depois de checar a permissão no código ---------- */

-- Conta nova com a primeira clínica. No Alpha, a pessoa responsável já entra como Alpha.
create or replace function public.create_organization(org_name text, org_plan text, owner uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_account uuid; org uuid;
begin
  insert into public.accounts (name, plan)
    values (org_name, case org_plan when 'professional' then 'premium' else org_plan end) returning id into v_account;
  insert into public.organizations (name, account_id) values (org_name, v_account) returning id into org;
  insert into public.organization_products (organization_id, product_key) values (org, 'medical');
  insert into public.memberships (organization_id, user_id, role) values (org, owner, 'owner');
  if org_plan = 'alpha' then
    insert into public.account_members (user_id, account_id) values (owner, v_account);
  end if;
  return org;
end $$;

-- Mais uma clínica na mesma conta (o limite do plano é conferido no gatilho).
create function public.add_clinic(p_account uuid, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare org uuid;
begin
  insert into public.organizations (name, account_id) values (p_name, p_account) returning id into org;
  insert into public.organization_products (organization_id, product_key) values (org, 'medical');
  return org;
end $$;

-- Troca o plano sem apagar nada. Para um plano menor, o que passa do limite precisa ser resolvido antes.
create function public.change_account_plan(p_account uuid, p_plan text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.accounts where id = p_account for no key update;
  if not found then raise exception 'account_not_found' using errcode = 'P0001'; end if;
  perform 1 from public.organizations where account_id = p_account order by id for no key update;
  if p_plan <> 'alpha' then
    if (select count(*) from public.organizations where account_id = p_account and status = 'active') > 1 then
      raise exception 'clinic_limit_reached' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.organizations o where o.account_id = p_account
                and (select count(*) from public.memberships m where m.organization_id = o.id) > public.seat_limit(p_plan)) then
      raise exception 'seat_limit_reached' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.organizations o where o.account_id = p_account and o.status = 'active'
                and not exists (select 1 from public.memberships m where m.organization_id = o.id and m.role = 'owner')) then
      raise exception 'clinic_without_owner' using errcode = 'P0001';
    end if;
  end if;
  if p_plan = 'start' then
    update public.ai_settings s set enabled = false from public.organizations o
     where o.id = s.organization_id and o.account_id = p_account and s.enabled;
  end if;
  update public.accounts set plan = p_plan where id = p_account;
  update public.organizations set plan = p_plan where account_id = p_account;
  if p_plan = 'alpha' then
    insert into public.account_members (user_id, account_id)
      select m.user_id, p_account from public.memberships m join public.organizations o on o.id = m.organization_id
       where o.account_id = p_account and m.role = 'owner'
    on conflict do nothing;
  end if;
end $$;

-- Classifica uma pessoa da equipe: 'alpha' (abre toda a conta), 'owner', 'doctor' ou 'attendant'.
create function public.set_member_role(p_org uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_account uuid; v_plan text;
begin
  select account_id into v_account from public.organizations where id = p_org;
  select plan into v_plan from public.accounts where id = v_account for no key update;
  if p_role not in ('alpha', 'owner', 'doctor', 'attendant') then
    raise exception 'invalid_role' using errcode = 'P0001';
  end if;
  if p_role = 'alpha' and v_plan <> 'alpha' then raise exception 'plan_not_alpha' using errcode = 'P0001'; end if;

  update public.memberships set role = (case p_role when 'alpha' then 'owner' else p_role end)::public.app_role
   where organization_id = p_org and user_id = p_user;
  if not found then raise exception 'member_not_found' using errcode = 'P0001'; end if;
  if p_role = 'alpha' then
    insert into public.account_members (user_id, account_id) values (p_user, v_account) on conflict do nothing;
  else
    delete from public.account_members where user_id = p_user and account_id = v_account;
  end if;

  -- Ninguém fica sem quem administre.
  if v_plan = 'alpha' then
    if not exists (select 1 from public.account_members where account_id = v_account) then
      raise exception 'last_owner' using errcode = 'P0001';
    end if;
  elsif not exists (select 1 from public.memberships where organization_id = p_org and role = 'owner') then
    raise exception 'last_owner' using errcode = 'P0001';
  end if;
end $$;

revoke execute on function public.organization_account(), public.same_account_only(), public.ai_needs_plan(),
  public.log_platform_access(), public.reaches_org(uuid, uuid), public.my_doctor_org(), public.doctor_has_conversation(uuid),
  public.doctor_has_contact(uuid), public.add_clinic(uuid, text), public.change_account_plan(uuid, text),
  public.set_member_role(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.my_doctor_org(), public.doctor_has_conversation(uuid), public.doctor_has_contact(uuid)
  to authenticated;
grant execute on function public.add_clinic(uuid, text), public.change_account_plan(uuid, text),
  public.set_member_role(uuid, uuid, text) to service_role;
