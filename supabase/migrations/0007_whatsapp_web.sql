-- MED.IA · WhatsApp Web (extensão do Chrome), alternativa à API oficial da Meta.
-- A extensão roda na aba do WhatsApp Web da clínica e fala só com o servidor do MED.IA, usando um
-- token próprio (aqui fica apenas o hash). Mensagens a enviar ficam em messages (status "queued",
-- canal "web") até a extensão buscar. Uma conexão por clínica; a API oficial continua disponível.

create table public.whatsapp_web_connections (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  token_hash text unique,
  pair_code_hash text unique,
  pair_expires_at timestamptz,
  paired_at timestamptz,
  phone text check (phone is null or phone ~ '^[1-9][0-9]{7,14}$'),
  state text not null default 'aguardando'
    check (state in ('aguardando', 'conectado', 'desconectado', 'numero_diferente', 'numero_em_uso')),
  last_seen_at timestamptz,
  synced_at timestamptz,          -- até quando as mensagens recebidas estão em dia
  last_campaign_at timestamptz not null default 'epoch', -- ritmo das campanhas
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Um número não pode estar em duas clínicas.
create unique index whatsapp_web_phone on public.whatsapp_web_connections (phone) where phone is not null;

alter table public.whatsapp_web_connections enable row level security;
revoke all on public.whatsapp_web_connections from anon, authenticated;
-- Hashes fora da lista: o navegador nunca lê o token nem o código.
grant select (organization_id, paired_at, phone, state, last_seen_at)
  on public.whatsapp_web_connections to authenticated;
create policy wa_web_select on public.whatsapp_web_connections for select to authenticated
  using (public.is_member(organization_id));

alter table public.messages add column channel text not null default 'cloud' check (channel in ('cloud', 'web'));
alter table public.messages add column claimed_at timestamptz;
create index messages_web_outbox on public.messages (organization_id, id) where channel = 'web' and status = 'queued';

-- Campanha guarda o canal com que foi criada: as antigas (modelos da Meta) nunca saem pelo WhatsApp Web.
alter table public.campaigns add column channel text not null default 'cloud' check (channel in ('cloud', 'web'));
alter table public.campaigns alter column template_name drop not null;
alter table public.campaigns add constraint campaigns_template_required
  check (channel = 'web' or template_name is not null);
create index campaign_recipients_message_idx on public.campaign_recipients (message_id) where message_id is not null;

-- Entrega à extensão o que falta enviar. Cada mensagem é entregue uma única vez: sem confirmação
-- em 3 minutos ela vira "failed" (melhor avisar a equipe do que mandar duas vezes ao paciente).
create function public.claim_web_outbox(p_org uuid, p_limit int)
returns table (id bigint, phone text, body text)
language plpgsql security definer set search_path = '' as $$
begin
  update public.messages m
     set status = 'failed',
         error = case when m.claimed_at is null
                      then 'Não enviada: o WhatsApp Web ficou fechado por mais de 12 horas.'
                      else 'Sem confirmação do envio. Confira no WhatsApp antes de reenviar.' end
   where m.organization_id = p_org and m.channel = 'web' and m.status = 'queued'
     and (m.claimed_at < now() - interval '3 minutes'
          or (m.claimed_at is null and m.created_at < now() - interval '12 hours'));

  return query
  with pick as (
    select m.id from public.messages m
     where m.organization_id = p_org and m.channel = 'web' and m.status = 'queued'
       and m.direction = 'out' and m.claimed_at is null
     order by m.id limit p_limit
     for update skip locked
  ), upd as (
    update public.messages m set claimed_at = now() from pick where m.id = pick.id
    returning m.id, m.conversation_id, m.body
  )
  select u.id, ct.phone, u.body
    from upd u
    join public.conversations cv on cv.id = u.conversation_id
    join public.contacts ct on ct.id = cv.contact_id
   order by u.id;
end $$;

-- Campanha pelo WhatsApp Web: o destinatário acompanha o resultado da mensagem.
create function public.campaign_web_result() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.campaign_recipients r
     set status = case when new.status = 'failed' then 'falhou' else 'enviada' end,
         error = case when new.status = 'failed' then left(new.error, 300) end,
         processed_at = now()
   where r.message_id = new.id;
  return new;
end $$;
create trigger messages_campaign_web after update of status on public.messages
  for each row
  when (new.channel = 'web' and new.status <> old.status and old.status in ('queued', 'failed'))
  execute function public.campaign_web_result();

revoke execute on function public.campaign_web_result() from public, anon, authenticated;
revoke execute on function public.claim_web_outbox(uuid, int) from public, anon, authenticated;
grant execute on function public.claim_web_outbox(uuid, int) to service_role;
