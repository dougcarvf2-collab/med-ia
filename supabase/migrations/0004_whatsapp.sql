-- MED.IA · Etapa 06 · WhatsApp oficial (Cloud API) e atendimento.
-- Uma conexão por clínica. O token de acesso da Meta nunca é legível pelo cliente:
-- só o servidor (service_role) lê essa coluna. Mensagens chegam pelo webhook (servidor)
-- e saem por ação do servidor; a equipe lê pelo RLS e só muda situação/responsável.

-- Pacientes de fora do Brasil também escrevem: o contato aceita qualquer número internacional (E.164 sem "+").
alter table public.contacts drop constraint contacts_phone_check;
alter table public.contacts add constraint contacts_phone_check check (phone ~ '^[1-9][0-9]{7,14}$');

create table public.whatsapp_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations (id) on delete cascade,
  phone_number_id text not null unique check (phone_number_id ~ '^[0-9]{5,30}$'),
  waba_id text check (waba_id is null or waba_id ~ '^[0-9]{5,30}$'),
  display_phone text not null check (display_phone ~ '^55[1-9][0-9]{9,10}$'),
  access_token text not null,
  status text not null default 'active' check (status in ('active', 'disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create type public.conversation_status as enum ('open', 'closed');

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  status public.conversation_status not null default 'open',
  assignee_id uuid references auth.users (id) on delete set null,
  last_message_at timestamptz not null default now(),
  last_inbound_at timestamptz,            -- abre a janela de 24h para resposta livre
  last_preview text,
  unread_count int not null default 0 check (unread_count >= 0),
  created_at timestamptz not null default now()
);
-- No máximo uma conversa aberta por contato.
create unique index conversations_one_open on public.conversations (contact_id) where status = 'open';
create index conversations_org_idx on public.conversations (organization_id, status, last_message_at desc);
create index conversations_assignee_idx on public.conversations (organization_id, assignee_id) where status = 'open';

create table public.messages (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  direction text not null check (direction in ('in', 'out', 'system')),
  kind text not null default 'text' check (kind in ('text', 'unsupported', 'event')),
  body text check (body is null or length(body) <= 4096),
  wa_message_id text unique,
  status text not null default 'received'
    check (status in ('received', 'queued', 'sent', 'delivered', 'read', 'failed')),
  error text,
  sender_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index messages_conv_idx on public.messages (conversation_id, created_at, id);

-- Coerência: conversa e mensagem na mesma clínica do contato/conversa.
create function public.check_conversation_org() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.contacts c where c.id = new.contact_id and c.organization_id = new.organization_id) then
    raise exception 'cross_org_reference' using errcode = 'P0001';
  end if;
  if new.assignee_id is not null and not exists (
       select 1 from public.memberships m where m.user_id = new.assignee_id and m.organization_id = new.organization_id) then
    raise exception 'assignee_not_member' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and (new.organization_id <> old.organization_id or new.contact_id <> old.contact_id) then
    raise exception 'conversation_immutable' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger conversations_org before insert or update on public.conversations
  for each row execute function public.check_conversation_org();

create function public.check_message_org() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.conversations c where c.id = new.conversation_id and c.organization_id = new.organization_id) then
    raise exception 'cross_org_reference' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger messages_org before insert on public.messages
  for each row execute function public.check_message_org();

-- Transferência e conclusão ficam registradas na própria conversa (mensagem de sistema).
create function public.conversation_events() returns trigger
language plpgsql security definer set search_path = '' as $$
declare who text; txt text;
begin
  if new.assignee_id is distinct from old.assignee_id then
    select coalesce(full_name, 'alguém') into who from public.profiles where id = new.assignee_id;
    txt := case when new.assignee_id is null then 'Conversa sem responsável' else 'Responsável: ' || who end;
    insert into public.messages (organization_id, conversation_id, direction, kind, body, status, sender_id)
    values (new.organization_id, new.id, 'system', 'event', txt, 'sent', auth.uid());
  end if;
  if new.status <> old.status then
    insert into public.messages (organization_id, conversation_id, direction, kind, body, status, sender_id)
    values (new.organization_id, new.id, 'system', 'event',
            case when new.status = 'closed' then 'Conversa concluída' else 'Conversa reaberta' end, 'sent', auth.uid());
  end if;
  return new;
end $$;
create trigger conversations_events after update on public.conversations
  for each row execute function public.conversation_events();

revoke execute on function public.check_conversation_org(), public.check_message_org(), public.conversation_events()
  from public, anon, authenticated;

-- RLS
alter table public.whatsapp_accounts enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

revoke all on public.whatsapp_accounts, public.conversations, public.messages from anon, authenticated;
-- Token fora da lista: o cliente não consegue lê-lo nem com select *.
grant select (id, organization_id, phone_number_id, waba_id, display_phone, status, created_at, updated_at)
  on public.whatsapp_accounts to authenticated;
grant select on public.conversations, public.messages to authenticated;
grant update (status, assignee_id, unread_count) on public.conversations to authenticated;

create policy wa_accounts_select on public.whatsapp_accounts for select to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']::public.app_role[]));

create policy conversations_select on public.conversations for select to authenticated
  using (public.is_member(organization_id));
create policy conversations_update on public.conversations for update to authenticated
  using (public.is_member(organization_id)) with check (public.is_member(organization_id));

create policy messages_select on public.messages for select to authenticated
  using (public.is_member(organization_id));
