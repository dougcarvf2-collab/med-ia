-- MED.IA · Campanhas (disparo de mensagens de modelo aprovadas pela Meta para grupos de contatos)
-- Fora da janela de 24h o WhatsApp só aceita "modelos" aprovados. Contato que pediu para não
-- receber (opt_out) nunca entra em campanha. Conteúdo administrativo apenas.

alter table public.contacts add column opt_out boolean not null default false;
alter table public.contacts add column opt_out_at timestamptz;
grant update (opt_out) on public.contacts to authenticated;

create type public.campaign_status as enum ('rascunho', 'agendada', 'enviando', 'concluida', 'cancelada');

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 120),
  template_name text not null check (template_name ~ '^[a-z0-9_]+$' and length(template_name) <= 512),
  template_lang text not null default 'pt_BR' check (template_lang ~ '^[a-z]{2}(_[A-Z]{2})?$'),
  body_preview text not null check (length(body_preview) between 1 and 1024),
  uses_name boolean not null default true, -- {{1}} do modelo = primeiro nome do contato
  audience jsonb not null default '{}' check (jsonb_typeof(audience) = 'object'),
  status public.campaign_status not null default 'rascunho',
  scheduled_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  total int not null default 0,
  sent int not null default 0,
  failed int not null default 0,
  skipped int not null default 0,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index campaigns_org_idx on public.campaigns (organization_id, created_at desc);
create index campaigns_due_idx on public.campaigns (status, scheduled_at) where status in ('agendada', 'enviando');

create table public.campaign_recipients (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  status text not null default 'pendente' check (status in ('pendente', 'enviada', 'falhou', 'ignorada')),
  error text check (error is null or length(error) <= 300),
  message_id bigint references public.messages (id) on delete set null,
  processed_at timestamptz,
  unique (campaign_id, contact_id)
);
create index campaign_recipients_pending_idx on public.campaign_recipients (campaign_id, id) where status = 'pendente';

create function public.check_campaign_recipient_org() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.campaigns c where c.id = new.campaign_id and c.organization_id = new.organization_id)
     or not exists (select 1 from public.contacts c where c.id = new.contact_id and c.organization_id = new.organization_id) then
    raise exception 'cross_org_reference' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger campaign_recipients_org before insert or update on public.campaign_recipients
  for each row execute function public.check_campaign_recipient_org();

create function public.campaign_touch() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.organization_id <> old.organization_id then
    raise exception 'organization_immutable' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger campaigns_touch before update on public.campaigns
  for each row execute function public.campaign_touch();

-- Descadastro registra a data e entra no histórico do contato.
create function public.contact_opt_out() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.opt_out is distinct from old.opt_out then
    new.opt_out_at := case when new.opt_out then now() else null end;
    insert into public.contact_events (organization_id, contact_id, actor_id, kind, body)
    values (new.organization_id, new.id, auth.uid(), 'updated',
            case when new.opt_out then 'Não quer receber campanhas' else 'Voltou a aceitar campanhas' end);
  end if;
  return new;
end $$;
create trigger contacts_opt_out before update of opt_out on public.contacts
  for each row execute function public.contact_opt_out();

revoke execute on function public.check_campaign_recipient_org(), public.campaign_touch(), public.contact_opt_out()
  from public, anon, authenticated;

alter table public.campaigns enable row level security;
alter table public.campaign_recipients enable row level security;
revoke all on public.campaigns, public.campaign_recipients from anon, authenticated;
-- Pela sessão, só responsável e administradores criam e editam; o envio roda no servidor.
grant select, insert, delete on public.campaigns to authenticated;
grant update (name, template_name, template_lang, body_preview, uses_name, audience, status, scheduled_at)
  on public.campaigns to authenticated;
grant select on public.campaign_recipients to authenticated;

create policy campaigns_select on public.campaigns for select to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']::public.app_role[]));
create policy campaigns_insert on public.campaigns for insert to authenticated
  with check (public.has_org_role(organization_id, array['owner', 'admin']::public.app_role[])
              and created_by = auth.uid() and status in ('rascunho', 'agendada'));
create policy campaigns_update on public.campaigns for update to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']::public.app_role[]))
  with check (public.has_org_role(organization_id, array['owner', 'admin']::public.app_role[])
              and status in ('rascunho', 'agendada', 'cancelada'));
create policy campaigns_delete on public.campaigns for delete to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']::public.app_role[]) and status in ('rascunho', 'cancelada'));
create policy campaign_recipients_select on public.campaign_recipients for select to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']::public.app_role[]));
