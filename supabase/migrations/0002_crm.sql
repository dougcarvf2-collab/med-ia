-- MED.IA · Etapa 05 · CRM (contatos, etiquetas, histórico)
-- CRM de relacionamento administrativo, NÃO é prontuário: sem campos clínicos.
-- Toda tabela carrega organization_id e tem RLS. A equipe da clínica lê e escreve
-- direto com a própria sessão; o banco garante o isolamento.

create type public.contact_status as enum ('novo', 'em_atendimento', 'agendado', 'paciente', 'inativo');

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 120),
  phone text not null check (phone ~ '^55[1-9][0-9]{9,10}$'), -- E.164 sem "+", Brasil, com DDD
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  status public.contact_status not null default 'novo',
  source text not null default 'manual' check (source in ('manual', 'whatsapp', 'site', 'indicacao', 'outro')),
  notes text check (notes is null or length(notes) <= 2000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, phone)
);
create index contacts_org_created_idx on public.contacts (organization_id, created_at desc);
create index contacts_org_status_idx on public.contacts (organization_id, status);
create index contacts_org_name_idx on public.contacts (organization_id, lower(name));

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  color text not null default 'teal' check (color in ('teal', 'blue', 'green', 'amber', 'red', 'gray')),
  created_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table public.contact_tags (
  contact_id uuid not null references public.contacts (id) on delete cascade,
  tag_id uuid not null references public.tags (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (contact_id, tag_id)
);
create index contact_tags_tag_idx on public.contact_tags (tag_id);

create table public.contact_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  actor_id uuid default auth.uid(),
  kind text not null check (kind in ('created', 'updated', 'status_changed', 'tag_added', 'tag_removed', 'note')),
  body text check (body is null or length(body) <= 1000),
  meta jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index contact_events_contact_idx on public.contact_events (contact_id, created_at desc);

-- Coerência entre tabelas: etiqueta e contato precisam ser da mesma clínica do vínculo.
create function public.check_contact_tag_org() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.contacts c where c.id = new.contact_id and c.organization_id = new.organization_id)
     or not exists (select 1 from public.tags t where t.id = new.tag_id and t.organization_id = new.organization_id) then
    raise exception 'cross_org_reference' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger contact_tags_org before insert or update on public.contact_tags
  for each row execute function public.check_contact_tag_org();

create function public.check_event_org() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.contacts c where c.id = new.contact_id and c.organization_id = new.organization_id) then
    raise exception 'cross_org_reference' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger contact_events_org before insert on public.contact_events
  for each row execute function public.check_event_org();

-- Histórico automático: o banco registra, o código não precisa lembrar.
create function public.contact_history() returns trigger
language plpgsql security definer set search_path = '' as $$
declare changed text[] := '{}';
begin
  if tg_op = 'INSERT' then
    insert into public.contact_events (organization_id, contact_id, actor_id, kind, meta)
    values (new.organization_id, new.id, auth.uid(), 'created', jsonb_build_object('source', new.source));
    return new;
  end if;
  -- organization_id nunca muda
  if new.organization_id <> old.organization_id then
    raise exception 'organization_immutable' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  if new.status <> old.status then
    insert into public.contact_events (organization_id, contact_id, actor_id, kind, meta)
    values (new.organization_id, new.id, auth.uid(), 'status_changed',
            jsonb_build_object('from', old.status, 'to', new.status));
  end if;
  if new.name is distinct from old.name then changed := array_append(changed, 'nome'); end if;
  if new.phone is distinct from old.phone then changed := array_append(changed, 'telefone'); end if;
  if new.email is distinct from old.email then changed := array_append(changed, 'e-mail'); end if;
  if new.notes is distinct from old.notes then changed := array_append(changed, 'observações'); end if;
  if new.source is distinct from old.source then changed := array_append(changed, 'origem'); end if;
  if array_length(changed, 1) > 0 then
    insert into public.contact_events (organization_id, contact_id, actor_id, kind, meta)
    values (new.organization_id, new.id, auth.uid(), 'updated', jsonb_build_object('fields', to_jsonb(changed)));
  end if;
  return new;
end $$;
create trigger contacts_history_ins after insert on public.contacts
  for each row execute function public.contact_history();
create trigger contacts_history_upd before update on public.contacts
  for each row execute function public.contact_history();

create function public.contact_tag_history() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; tname text;
begin
  if tg_op = 'INSERT' then r := new; else r := old; end if;
  select name into tname from public.tags where id = r.tag_id;
  -- contato apagado em cascata: não há onde registrar
  if not exists (select 1 from public.contacts where id = r.contact_id) then return null; end if;
  insert into public.contact_events (organization_id, contact_id, actor_id, kind, meta)
  values (r.organization_id, r.contact_id, auth.uid(),
          case when tg_op = 'INSERT' then 'tag_added' else 'tag_removed' end,
          jsonb_build_object('tag', coalesce(tname, '')));
  return null;
end $$;
create trigger contact_tags_history after insert or delete on public.contact_tags
  for each row execute function public.contact_tag_history();

-- RLS
alter table public.contacts enable row level security;
alter table public.tags enable row level security;
alter table public.contact_tags enable row level security;
alter table public.contact_events enable row level security;

revoke all on public.contacts, public.tags, public.contact_tags, public.contact_events from anon, authenticated;
grant select, insert, delete on public.contacts, public.tags, public.contact_tags to authenticated;
-- Só as colunas editáveis: autoria, clínica e datas não mudam pelo cliente.
grant update (name, phone, email, status, source, notes) on public.contacts to authenticated;
grant update (name, color) on public.tags to authenticated;
grant select on public.contact_events to authenticated;
grant insert (organization_id, contact_id, kind, body) on public.contact_events to authenticated;

create policy contacts_select on public.contacts for select to authenticated
  using (public.is_member(organization_id));
create policy contacts_insert on public.contacts for insert to authenticated
  with check (public.is_member(organization_id) and created_by = auth.uid());
create policy contacts_update on public.contacts for update to authenticated
  using (public.is_member(organization_id)) with check (public.is_member(organization_id));
create policy contacts_delete on public.contacts for delete to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']::public.app_role[]));

create policy tags_select on public.tags for select to authenticated
  using (public.is_member(organization_id));
create policy tags_insert on public.tags for insert to authenticated
  with check (public.is_member(organization_id));
create policy tags_update on public.tags for update to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']::public.app_role[]))
  with check (public.has_org_role(organization_id, array['owner', 'admin']::public.app_role[]));
create policy tags_delete on public.tags for delete to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']::public.app_role[]));

create policy contact_tags_select on public.contact_tags for select to authenticated
  using (public.is_member(organization_id));
create policy contact_tags_insert on public.contact_tags for insert to authenticated
  with check (public.is_member(organization_id));
create policy contact_tags_delete on public.contact_tags for delete to authenticated
  using (public.is_member(organization_id));

create policy contact_events_select on public.contact_events for select to authenticated
  using (public.is_member(organization_id));
-- Pelo cliente só se escrevem notas; o resto vem dos gatilhos.
create policy contact_events_insert_note on public.contact_events for insert to authenticated
  with check (public.is_member(organization_id) and kind = 'note' and length(trim(body)) > 0);
