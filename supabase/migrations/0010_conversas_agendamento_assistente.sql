-- MED.IA · Conversas do celular no Atendimento, mensagem agendada e assistente virtual no primeiro contato.

-- A tela de Atendimento busca o nome da equipe por este vínculo; sem ele a consulta falhava.
alter table public.memberships add constraint memberships_profile_fkey
  foreign key (user_id) references public.profiles (id) on delete cascade;

/* ---------- Conversas que já estavam no celular ---------- */

-- p_chats: [{"phone","phones":[com e sem o 9],"name","provisional","unread","messages":[{"id","out","at","kind","body","status"}]}],
-- com as mensagens da mais antiga para a mais nova. Repetir não duplica nada.
create function public.import_whatsapp_chats(p_org uuid, p_chats jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare c jsonb; v_contact uuid; v_conv uuid; v_new boolean; v_last jsonb; v_at timestamptz; v_in timestamptz;
begin
  -- Uma importação por vez; também barra a clínica que desconectou no meio do caminho.
  perform 1 from public.whatsapp_web_connections
   where organization_id = p_org and mode = 'servidor' and phone is not null for no key update;
  if not found then return; end if;

  for c in select x from jsonb_array_elements(p_chats) x loop
    v_last := c -> 'messages' -> -1;
    continue when v_last is null;
    v_at := (v_last ->> 'at')::timestamptz;
    select max((m ->> 'at')::timestamptz) into v_in
      from jsonb_array_elements(c -> 'messages') m where not (m ->> 'out')::boolean;

    select id into v_contact from public.contacts
     where organization_id = p_org and phone in (select jsonb_array_elements_text(c -> 'phones')) limit 1;
    if v_contact is null then
      insert into public.contacts (organization_id, name, phone, source, created_by)
      values (p_org, c ->> 'name', c ->> 'phone', 'whatsapp', null)
      on conflict (organization_id, phone) do update set phone = excluded.phone returning id into v_contact;
    elsif not (c ->> 'provisional')::boolean then
      update public.contacts set name = c ->> 'name' where id = v_contact and name ~ '^WhatsApp \d{4}$';
    end if;

    select id into v_conv from public.conversations where contact_id = v_contact
     order by status, last_message_at desc limit 1;
    v_new := v_conv is null;
    if v_new then
      insert into public.conversations (organization_id, contact_id, status, last_message_at)
      values (p_org, v_contact, case when v_at > now() - interval '30 days' then 'open' else 'closed' end::public.conversation_status, v_at)
      returning id into v_conv;
    end if;

    insert into public.messages (organization_id, conversation_id, direction, kind, body, wa_message_id, status, channel, created_at)
      select p_org, v_conv, case when (m ->> 'out')::boolean then 'out' else 'in' end, m ->> 'kind', m ->> 'body',
             m ->> 'id', m ->> 'status', 'web', (m ->> 'at')::timestamptz
        from jsonb_array_elements(c -> 'messages') with ordinality as t(m, n) order by n
    on conflict (wa_message_id) do nothing;

    update public.conversations
       set last_message_at = greatest(last_message_at, v_at),
           last_inbound_at = greatest(last_inbound_at, v_in),
           last_preview = case when v_new or last_preview is null or v_at > last_message_at then left(v_last ->> 'body', 140) else last_preview end,
           unread_count = case when v_new then (c ->> 'unread')::int else unread_count end
     where id = v_conv;
  end loop;
end $$;
revoke execute on function public.import_whatsapp_chats(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.import_whatsapp_chats(uuid, jsonb) to service_role;

/* ---------- Mensagem agendada ---------- */

create table public.scheduled_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 4096),
  send_at timestamptz not null,
  status text not null default 'agendada' check (status in ('agendada', 'enviada', 'cancelada', 'falhou')),
  message_id bigint references public.messages (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index scheduled_messages_due on public.scheduled_messages (organization_id, send_at) where status = 'agendada';
create index scheduled_messages_conv on public.scheduled_messages (conversation_id, send_at);
create trigger scheduled_messages_org before insert on public.scheduled_messages
  for each row execute function public.check_message_org();

alter table public.scheduled_messages enable row level security;
revoke all on public.scheduled_messages from anon, authenticated;
grant select on public.scheduled_messages to authenticated;
create policy scheduled_messages_select on public.scheduled_messages for select to authenticated
  using (public.is_member(organization_id));

-- Coloca na fila de envio o que venceu. Mais de 12 horas de atraso (WhatsApp fora do ar): não sai mais.
create function public.queue_scheduled_messages(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record; v_conv uuid; v_msg bigint;
begin
  for r in
    select s.id, s.conversation_id, s.body, s.send_at, s.created_by, cv.contact_id
      from public.scheduled_messages s join public.conversations cv on cv.id = s.conversation_id
     where s.organization_id = p_org and s.status = 'agendada' and s.send_at <= now()
     order by s.send_at limit 5
     for update of s skip locked
  loop
    if r.send_at < now() - interval '12 hours' then
      update public.scheduled_messages set status = 'falhou' where id = r.id;
      continue;
    end if;
    -- O contato pode ter outra conversa aberta desde o agendamento.
    select id into v_conv from public.conversations where contact_id = r.contact_id and status = 'open';
    v_conv := coalesce(v_conv, r.conversation_id);
    insert into public.messages (organization_id, conversation_id, direction, kind, body, status, channel, sender_id)
    values (p_org, v_conv, 'out', 'text', r.body, 'queued', 'web', r.created_by) returning id into v_msg;
    update public.conversations set last_message_at = now(), last_preview = left(r.body, 140) where id = v_conv;
    update public.scheduled_messages set status = 'enviada', message_id = v_msg where id = r.id;
  end loop;
end $$;
revoke execute on function public.queue_scheduled_messages(uuid) from public, anon, authenticated;
grant execute on function public.queue_scheduled_messages(uuid) to service_role;

/* ---------- Assistente virtual (primeiro contato) ---------- */

create table public.ai_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  enabled boolean not null default false,
  enabled_at timestamptz,                 -- conversa anterior à ativação não é respondida
  assistant_name text not null default 'Mia' check (length(trim(assistant_name)) between 2 and 40),
  clinic_info text not null default '' check (length(clinic_info) <= 6000),
  wait_minutes int not null default 3 check (wait_minutes between 1 and 60),
  open_hour int not null default 8 check (open_hour between 0 and 23),
  close_hour int not null default 18 check (close_hour between 1 and 24),
  weekend boolean not null default false, -- a equipe atende sábado e domingo
  monthly_limit int not null default 1000 check (monthly_limit between 1 and 20000),
  updated_at timestamptz not null default now(),
  check (open_hour < close_hour)
);
create table public.ai_conversations (
  conversation_id uuid primary key references public.conversations (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  state text not null default 'ativa' check (state in ('ativa', 'parada')),
  reason text,
  summary text check (summary is null or length(summary) <= 600),
  replies int not null default 0,
  tries int not null default 0,
  handled_message_id bigint,
  claimed_at timestamptz,
  updated_at timestamptz not null default now()
);
-- Consumo por agente e por clínica.
create table public.ai_usage (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  agent text not null,
  model text not null,
  input_tokens int not null,
  output_tokens int not null,
  cost_usd numeric(12, 6) not null,
  created_at timestamptz not null default now()
);
create index ai_usage_org_idx on public.ai_usage (organization_id, agent, created_at);
alter table public.messages add column ai boolean not null default false;

alter table public.ai_settings enable row level security;
alter table public.ai_conversations enable row level security;
alter table public.ai_usage enable row level security;
revoke all on public.ai_settings, public.ai_conversations, public.ai_usage from anon, authenticated;
grant select on public.ai_conversations to authenticated;
create policy ai_conversations_select on public.ai_conversations for select to authenticated
  using (public.is_member(organization_id));

-- Conversas esperando a assistente. Só primeiro contato: ninguém da equipe escreveu para a pessoa, por aqui ou pelo celular.
create function public.ai_due(p_org uuid) returns table (conversation_id uuid, message_id bigint)
language sql stable security definer set search_path = '' as $$
  select cv.id, l.id
    from public.ai_settings s
    join public.conversations cv on cv.organization_id = s.organization_id
    join public.contacts ct on ct.id = cv.contact_id
    left join public.ai_conversations a on a.conversation_id = cv.id
    cross join lateral (
      select m.id, m.direction, m.created_at from public.messages m
       where m.conversation_id = cv.id and m.direction <> 'system'
       order by m.created_at desc, m.id desc limit 1) l
    cross join lateral (select now() at time zone 'America/Sao_Paulo' as t) h
   where s.organization_id = p_org and s.enabled
     and cv.status = 'open' and cv.assignee_id is null and not ct.opt_out
     and cv.last_inbound_at > greatest(now() - interval '6 hours', s.enabled_at)
     and l.direction = 'in'
     and (a.conversation_id is null
          or (a.state = 'ativa' and a.replies < 8 and a.handled_message_id is distinct from l.id
              and (a.claimed_at is null or a.claimed_at < now() - interval '2 minutes')))
     and l.created_at < now() - case
           when a.replies > 0 then interval '15 seconds' -- a pessoa pode escrever em várias mensagens
           when extract(hour from h.t) >= s.open_hour and extract(hour from h.t) < s.close_hour
                and (s.weekend or extract(isodow from h.t) < 6) then make_interval(mins => s.wait_minutes)
           else interval '20 seconds' end
     and not exists (select 1 from public.messages m join public.conversations o on o.id = m.conversation_id
                      where o.contact_id = cv.contact_id and m.direction = 'out' and not m.ai)
     and (select count(*) from public.ai_usage u
           where u.organization_id = p_org and u.agent = 'primeiro_contato'
             and u.created_at >= date_trunc('month', h.t) at time zone 'America/Sao_Paulo') < s.monthly_limit;
$$;

-- Reserva até p_limit conversas: duas trocas ao mesmo tempo não geram duas respostas. Depois de 3 falhas, fica para a equipe.
create function public.claim_ai_conversations(p_org uuid, p_limit int)
returns table (conversation_id uuid, message_id bigint, replies int)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  return query
  with got as (
    insert into public.ai_conversations as a (conversation_id, organization_id, claimed_at, tries)
      select d.conversation_id, p_org, now(), 1 from public.ai_due(p_org) d limit p_limit
    on conflict (conversation_id) do update
       set claimed_at = now(), tries = a.tries + 1, updated_at = now(),
           state = case when a.tries >= 3 then 'parada' else a.state end,
           reason = case when a.tries >= 3 then 'falha' else a.reason end
     where a.state = 'ativa' and (a.claimed_at is null or a.claimed_at < now() - interval '2 minutes')
    returning a.conversation_id, a.replies, a.state
  )
  select g.conversation_id, d.message_id, g.replies
    from got g join public.ai_due(p_org) d on d.conversation_id = g.conversation_id where g.state = 'ativa';
end $$;

-- Grava a resposta se nada mudou enquanto ela era escrita. p_stop: motivo para a assistente parar, ou null.
create function public.finish_ai_reply(p_conv uuid, p_message bigint, p_body text, p_stop text, p_summary text, p_name text)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare cv public.conversations; v_last bigint;
begin
  select * into cv from public.conversations where id = p_conv for update;
  if not found then return false; end if;
  if cv.status <> 'open' or cv.assignee_id is not null
     or not exists (select 1 from public.ai_settings where organization_id = cv.organization_id and enabled)
     or not exists (select 1 from public.ai_conversations where conversation_id = p_conv and state = 'ativa')
     or exists (select 1 from public.messages m join public.conversations o on o.id = m.conversation_id
                 where o.contact_id = cv.contact_id and m.direction = 'out' and not m.ai) then
    update public.ai_conversations set claimed_at = null where conversation_id = p_conv;
    return false;
  end if;
  select id into v_last from public.messages where conversation_id = p_conv and direction <> 'system'
   order by created_at desc, id desc limit 1;
  if v_last <> p_message then -- a pessoa escreveu mais: responde tudo na próxima volta
    update public.ai_conversations set claimed_at = null, tries = 0 where conversation_id = p_conv;
    return false;
  end if;

  insert into public.messages (organization_id, conversation_id, direction, kind, body, status, channel, ai)
  values (cv.organization_id, p_conv, 'out', 'text', p_body, 'queued', 'web', true);
  -- As não lidas continuam: a equipe precisa ver que há conversa nova.
  update public.conversations set last_message_at = now(), last_preview = left(p_body, 140) where id = p_conv;
  update public.ai_conversations
     set replies = replies + 1, tries = 0, claimed_at = null, handled_message_id = p_message, updated_at = now(),
         summary = coalesce(left(p_summary, 600), summary),
         state = case when p_stop is null then 'ativa' else 'parada' end, reason = p_stop
   where conversation_id = p_conv;
  if length(trim(p_name)) between 2 and 120 then
    update public.contacts set name = trim(p_name) where id = cv.contact_id and name ~ '^WhatsApp \d{4}$';
  end if;
  return true;
end $$;
revoke execute on function public.ai_due(uuid) from public, anon, authenticated;
revoke execute on function public.claim_ai_conversations(uuid, int) from public, anon, authenticated;
revoke execute on function public.finish_ai_reply(uuid, bigint, text, text, text, text) from public, anon, authenticated;
grant execute on function public.ai_due(uuid) to service_role;
grant execute on function public.claim_ai_conversations(uuid, int) to service_role;
grant execute on function public.finish_ai_reply(uuid, bigint, text, text, text, text) to service_role;

/* ---------- O conector também acorda para agendadas e para a assistente ---------- */

create or replace function public.claim_whatsapp_sessions(p_worker uuid, p_limit int)
returns table (organization_id uuid, stop boolean, paired boolean, has_work boolean)
language sql security definer set search_path = '' as $$
  with pick as (
    select c.organization_id
      from public.whatsapp_web_connections c
      join public.organizations o on o.id = c.organization_id
     where c.mode = 'servidor'
       and (c.lease_worker = p_worker or c.lease_until is null or c.lease_until < now())
       and (c.stop_requested_at is not null
            or (o.status = 'active'
                and c.state not in ('encerrado', 'bloqueado', 'numero_em_uso')
                and (c.paired_at is not null or c.qr_until > now())))
     order by (c.lease_worker = p_worker) desc nulls last, c.created_at
     limit p_limit
     for update of c skip locked
  ), upd as (
    update public.whatsapp_web_connections c
       set lease_worker = p_worker, lease_until = now() + interval '60 seconds'
      from pick where c.organization_id = pick.organization_id
    returning c.organization_id, c.stop_requested_at, c.paired_at, c.last_campaign_at
  )
  select u.organization_id, u.stop_requested_at is not null, u.paired_at is not null,
         exists (select 1 from public.messages m
                  where m.organization_id = u.organization_id and m.channel = 'web'
                    and m.status = 'queued' and m.claimed_at is null)
         or (u.last_campaign_at < now() - interval '30 seconds'
             and exists (select 1 from public.campaigns g
                          where g.organization_id = u.organization_id and g.channel = 'web' and g.status = 'enviando'))
         or exists (select 1 from public.scheduled_messages s
                     where s.organization_id = u.organization_id and s.status = 'agendada' and s.send_at <= now())
         or exists (select 1 from public.ai_due(u.organization_id))
    from upd u;
$$;
