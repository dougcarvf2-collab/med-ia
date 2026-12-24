-- MED.IA · Recepção e dúvidas: a assistente atende também quem já é contato, usa perguntas e respostas
-- cadastradas e pode só sugerir, com a equipe aprovando antes de enviar.

/* ---------- Configuração ---------- */

alter table public.ai_settings
  add column mode text not null default 'sugerir' check (mode in ('sugerir', 'automatico')),
  add column audience text not null default 'todos' check (audience in ('primeiro', 'todos')),
  -- Horas sem ninguém da equipe escrever até a assistente voltar à conversa.
  add column resume_hours int not null default 8 check (resume_hours between 1 and 168);

create table public.ai_faq (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  question text not null check (length(trim(question)) between 3 and 200),
  answer text not null check (length(trim(answer)) between 1 and 500),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ai_faq_org on public.ai_faq (organization_id, created_at);

-- O contexto da IA é limitado: até 60 por clínica.
create function public.check_ai_faq_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.organizations where id = new.organization_id for no key update;
  if (select count(*) from public.ai_faq where organization_id = new.organization_id) >= 60 then
    raise exception 'faq_limit' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger ai_faq_limit before insert on public.ai_faq for each row execute function public.check_ai_faq_limit();
revoke execute on function public.check_ai_faq_limit() from public, anon, authenticated;

-- O que perguntaram e não havia resposta cadastrada.
create table public.ai_questions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete set null,
  question text not null check (length(question) between 5 and 200),
  times int not null default 1,
  status text not null default 'aberta' check (status in ('aberta', 'respondida', 'dispensada')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index ai_questions_open on public.ai_questions (organization_id, lower(question)) where status = 'aberta';

/* ---------- Atendimentos da assistente, para medir ---------- */

-- Começa na primeira resposta que saiu. reason: por que passou para a equipe.
create table public.ai_sessions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  started_at timestamptz not null default now(),
  reason text
);
create index ai_sessions_org on public.ai_sessions (organization_id, started_at);
create index ai_sessions_conv on public.ai_sessions (conversation_id);
alter table public.ai_conversations
  add column session_id uuid references public.ai_sessions (id) on delete set null;

/* ---------- Sugestões esperando a equipe ---------- */

create table public.ai_suggestions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 4096),
  reason text,
  status text not null default 'pendente' check (status in ('pendente', 'enviada', 'editada', 'descartada', 'vencida')),
  message_id bigint references public.messages (id) on delete set null, -- a mensagem que saiu
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index ai_suggestions_pending on public.ai_suggestions (conversation_id) where status = 'pendente';
create index ai_suggestions_org on public.ai_suggestions (organization_id, status, created_at);
create trigger ai_suggestions_org_check before insert on public.ai_suggestions
  for each row execute function public.check_message_org();

alter table public.ai_faq enable row level security;
alter table public.ai_questions enable row level security;
alter table public.ai_sessions enable row level security;
alter table public.ai_suggestions enable row level security;
revoke all on public.ai_faq, public.ai_questions, public.ai_sessions, public.ai_suggestions from anon, authenticated;
grant select on public.ai_suggestions to authenticated;
create policy ai_suggestions_select on public.ai_suggestions for select to authenticated
  using (public.is_member(organization_id));

-- Alguém da equipe respondeu por conta própria, por aqui ou pelo celular: a sugestão perde a validade.
create function public.expire_ai_suggestion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.ai_suggestions set status = 'vencida', decided_at = now()
   where conversation_id = new.conversation_id and status = 'pendente'
     and new.created_at > created_at - interval '1 minute';
  return null;
end $$;
create trigger messages_expire_suggestion after insert on public.messages
  for each row when (new.direction = 'out' and not new.ai) execute function public.expire_ai_suggestion();
revoke execute on function public.expire_ai_suggestion() from public, anon, authenticated;

/* ---------- Quem a assistente atende ---------- */

-- A equipe escreveu para a pessoa no período? Campanha não conta: quem responde a uma pode ser atendido.
create function public.team_wrote(p_contact uuid, p_from timestamptz, p_to timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversations o join public.messages m on m.conversation_id = o.id
     where o.contact_id = p_contact and m.direction = 'out' and not m.ai
       and m.created_at >= p_from and m.created_at <= p_to
       and not exists (select 1 from public.campaign_recipients r where r.message_id = m.id))
$$;

create function public.from_phone_book(p_contact uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.contact_events e
                  where e.contact_id = p_contact and e.kind = 'created' and e.meta ->> 'source' = 'agenda')
$$;

create function public.ai_may_talk(p_conv uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.conversations cv
      join public.contacts ct on ct.id = cv.contact_id
      join public.ai_settings s on s.organization_id = cv.organization_id
     where cv.id = p_conv and s.enabled and cv.status = 'open' and not ct.opt_out
       -- "Parar" vale para a pessoa, até alguém ligar de novo.
       and not exists (select 1 from public.ai_conversations x join public.conversations o on o.id = x.conversation_id
                        where o.contact_id = ct.id and x.reason = 'equipe')
       and case s.audience
         when 'primeiro' then
           cv.assignee_id is null and not public.team_wrote(ct.id, '-infinity', 'infinity') and not public.from_phone_book(ct.id)
         else
           not public.team_wrote(ct.id, now() - make_interval(hours => s.resume_hours), 'infinity')
           and (cv.assignee_id is null
                or not exists (select 1 from public.messages m
                                where m.conversation_id = cv.id and m.direction = 'system' and m.body like 'Responsável:%'
                                  and m.created_at > now() - make_interval(hours => s.resume_hours)))
       end)
$$;

-- Atendimento novo: a primeira vez ou, para todos os contatos, depois de um tempo parada.
create function public.ai_new_round(a public.ai_conversations, s public.ai_settings) returns boolean
language sql stable set search_path = '' as $$
  select a.conversation_id is null
      or (s.audience = 'todos' and a.reason is distinct from 'equipe'
          and a.updated_at < now() - make_interval(hours => s.resume_hours))
$$;

create or replace function public.ai_due(p_org uuid) returns table (conversation_id uuid, message_id bigint)
language sql stable security definer set search_path = '' as $$
  select cv.id, l.id
    from public.ai_settings s
    join public.conversations cv on cv.organization_id = s.organization_id
    left join public.ai_conversations a on a.conversation_id = cv.id
    cross join lateral (
      select m.id, m.direction, m.created_at from public.messages m
       -- Sem as respostas dela: a pessoa pode ter escrito no mesmo instante, e a hora do WhatsApp vem sem fração.
       where m.conversation_id = cv.id and m.direction <> 'system' and not m.ai
       order by m.created_at desc, m.id desc limit 1) l
    cross join lateral (select now() at time zone 'America/Sao_Paulo' as t) h
    cross join lateral (select public.ai_new_round(a, s) as fresh) r
   where s.organization_id = p_org and s.enabled and cv.status = 'open'
     and cv.last_inbound_at > greatest(now() - interval '6 hours', s.enabled_at)
     and l.direction = 'in'
     and a.handled_message_id is distinct from l.id
     and (r.fresh or (a.state = 'ativa' and a.replies < 8
                      and (a.claimed_at is null or a.claimed_at < now() - interval '2 minutes')))
     and l.created_at < now() - case
           when s.mode = 'sugerir' or (a.replies > 0 and not r.fresh) then interval '15 seconds' -- a pessoa pode escrever em várias mensagens
           when extract(hour from h.t) >= s.open_hour and extract(hour from h.t) < s.close_hour
                and (s.weekend or extract(isodow from h.t) < 6) then make_interval(mins => s.wait_minutes)
           else interval '20 seconds' end
     and (select count(*) from public.ai_usage u
           where u.organization_id = p_org
             and u.created_at >= date_trunc('month', h.t) at time zone 'America/Sao_Paulo') < s.monthly_limit
     and public.ai_may_talk(cv.id);
$$;

-- Reserva até p_limit conversas: duas trocas ao mesmo tempo não geram duas respostas. Depois de 3 falhas, fica para a equipe.
-- known: a clínica já conhece a pessoa.
drop function public.claim_ai_conversations(uuid, int);
create function public.claim_ai_conversations(p_org uuid, p_limit int)
returns table (conversation_id uuid, message_id bigint, replies int, known boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare d record; a public.ai_conversations; s public.ai_settings; v_fresh boolean;
begin
  select * into s from public.ai_settings where organization_id = p_org;
  for d in select x.conversation_id as conv, x.message_id as msg from public.ai_due(p_org) x limit p_limit loop
    insert into public.ai_conversations (conversation_id, organization_id, updated_at)
      values (d.conv, p_org, '-infinity') on conflict do nothing;
    select * into a from public.ai_conversations where conversation_id = d.conv for update;
    -- Outra troca chegou antes.
    continue when a.claimed_at > now() - interval '2 minutes' or a.handled_message_id = d.msg or a.reason = 'equipe';
    v_fresh := a.updated_at = '-infinity' or public.ai_new_round(a, s);
    continue when not v_fresh and a.state <> 'ativa';
    if v_fresh then
      update public.ai_conversations
         set state = 'ativa', reason = null, summary = null, session_id = null, replies = 0, tries = 1, claimed_at = now(), updated_at = now()
       where conversation_id = d.conv;
    elsif a.tries >= 3 then
      update public.ai_conversations set state = 'parada', reason = 'falha', updated_at = now() where conversation_id = d.conv;
      update public.ai_sessions set reason = 'falha' where id = a.session_id;
      continue;
    else
      update public.ai_conversations set tries = a.tries + 1, claimed_at = now(), updated_at = now() where conversation_id = d.conv;
    end if;
    conversation_id := d.conv; message_id := d.msg; replies := case when v_fresh then 0 else a.replies end;
    select public.team_wrote(cv.contact_id, '-infinity', 'infinity') or public.from_phone_book(cv.contact_id) into known
      from public.conversations cv where cv.id = d.conv;
    return next;
  end loop;
end $$;

/* ---------- Gravar a resposta ---------- */

-- Põe a mensagem na fila e conta no atendimento. p_by: quem da equipe aprovou, ou null no automático.
create function public.send_ai_message(p_conv uuid, p_body text, p_reason text, p_by uuid) returns bigint
language plpgsql security definer set search_path = '' as $$
declare a public.ai_conversations; v_msg bigint; v_session uuid;
begin
  select * into a from public.ai_conversations where conversation_id = p_conv for update;
  insert into public.messages (organization_id, conversation_id, direction, kind, body, status, channel, ai, sender_id)
  values (a.organization_id, p_conv, 'out', 'text', p_body, 'queued', 'web', true, p_by) returning id into v_msg;
  -- No automático as não lidas continuam: a equipe precisa ver que há conversa nova.
  update public.conversations
     set last_message_at = now(), last_preview = left(p_body, 140), unread_count = case when p_by is null then unread_count else 0 end
   where id = p_conv;
  v_session := a.session_id;
  if v_session is null then
    insert into public.ai_sessions (organization_id, conversation_id, reason) values (a.organization_id, p_conv, p_reason)
    returning id into v_session;
  else
    update public.ai_sessions set reason = coalesce(p_reason, reason) where id = v_session;
  end if;
  update public.ai_conversations set replies = replies + 1, session_id = v_session, updated_at = now() where conversation_id = p_conv;
  return v_msg;
end $$;

-- Grava a resposta se nada mudou enquanto ela era escrita: no modo sugerir, ela espera a equipe.
-- p_stop: motivo para a assistente parar, ou null. p_question: o que ela não soube responder.
drop function public.finish_ai_reply(uuid, bigint, text, text, text, text);
create function public.finish_ai_reply(
  p_conv uuid, p_message bigint, p_body text, p_stop text, p_summary text, p_name text, p_question text default null)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare cv public.conversations; v_last bigint; v_mode text; v_question text := left(trim(p_question), 200);
begin
  select * into cv from public.conversations where id = p_conv for update;
  if not found then return false; end if;
  if not public.ai_may_talk(p_conv)
     or not exists (select 1 from public.ai_conversations where conversation_id = p_conv and state = 'ativa') then
    update public.ai_conversations set claimed_at = null where conversation_id = p_conv;
    return false;
  end if;
  select id into v_last from public.messages where conversation_id = p_conv and direction <> 'system' and not ai
   order by created_at desc, id desc limit 1;
  if v_last <> p_message then -- a pessoa escreveu mais: responde tudo na próxima volta
    update public.ai_conversations set claimed_at = null, tries = 0 where conversation_id = p_conv;
    return false;
  end if;

  select mode into v_mode from public.ai_settings where organization_id = cv.organization_id;
  update public.ai_suggestions set status = 'vencida', decided_at = now() where conversation_id = p_conv and status = 'pendente';
  if v_mode = 'sugerir' then
    insert into public.ai_suggestions (organization_id, conversation_id, body, reason) values (cv.organization_id, p_conv, p_body, p_stop);
  else
    perform public.send_ai_message(p_conv, p_body, p_stop, null);
  end if;
  update public.ai_conversations
     set tries = 0, claimed_at = null, handled_message_id = p_message, updated_at = now(),
         summary = coalesce(left(p_summary, 600), summary),
         state = case when p_stop is null then 'ativa' else 'parada' end, reason = p_stop
   where conversation_id = p_conv;
  if length(trim(p_name)) between 2 and 120 then
    update public.contacts set name = trim(p_name) where id = cv.contact_id and name ~ '^WhatsApp \d{4}$';
  end if;
  if length(v_question) >= 5 then
    insert into public.ai_questions as q (organization_id, conversation_id, question) values (cv.organization_id, p_conv, v_question)
    on conflict (organization_id, lower(question)) where status = 'aberta'
    do update set times = q.times + 1, conversation_id = excluded.conversation_id, updated_at = now();
  end if;
  return true;
end $$;

-- A equipe envia (com ou sem mudança) ou descarta a sugestão. p_body null: descartar. false: já não vale.
create function public.decide_ai_suggestion(p_org uuid, p_id uuid, p_user uuid, p_body text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare g public.ai_suggestions; v_conv uuid;
begin
  -- Mesma ordem de travas de finish_ai_reply: primeiro a conversa.
  select conversation_id into v_conv from public.ai_suggestions where id = p_id and organization_id = p_org;
  perform 1 from public.conversations where id = v_conv for update;
  select * into g from public.ai_suggestions where id = p_id and organization_id = p_org and status = 'pendente' for update;
  if not found then return false; end if;
  if p_body is null then
    update public.ai_suggestions set status = 'descartada', decided_by = p_user, decided_at = now() where id = p_id;
    return true;
  end if;
  if not exists (select 1 from public.conversations where id = v_conv and status = 'open') then return false; end if;
  update public.ai_suggestions
     set status = case when trim(p_body) = trim(g.body) then 'enviada' else 'editada' end, decided_by = p_user, decided_at = now(),
         message_id = public.send_ai_message(v_conv, trim(p_body), g.reason, p_user)
   where id = p_id;
  return true;
end $$;

/* ---------- Resultado ---------- */

-- Encerrado: passou para a equipe, a equipe escreveu nas 24 horas seguintes, ou esse prazo acabou.
create function public.ai_report(p_org uuid, p_days int) returns jsonb
language sql stable security definer set search_path = '' as $$
  with x as (
    select z.id, z.reason, z.started_at,
           public.team_wrote(cv.contact_id, z.started_at, z.started_at + interval '24 hours') as team
      from public.ai_sessions z join public.conversations cv on cv.id = z.conversation_id
     where z.organization_id = p_org and z.started_at > now() - make_interval(days => p_days)
  ), done as (
    select coalesce(reason, case when team then 'equipe_entrou' end) as why from x
     where reason is not null or team or started_at < now() - interval '24 hours'
  )
  select jsonb_build_object(
    'sessions', (select count(*) from x),
    'done', (select count(*) from done),
    'alone', (select count(*) from done where why is null),
    'reasons', coalesce((select jsonb_object_agg(why, n) from (select why, count(*) n from done where why is not null group by why) r), '{}'),
    'suggestions', coalesce((select jsonb_object_agg(status, n) from (
      select status, count(*) n from public.ai_suggestions
       where organization_id = p_org and created_at > now() - make_interval(days => p_days) group by status) g), '{}'))
$$;

revoke execute on function
  public.team_wrote(uuid, timestamptz, timestamptz), public.from_phone_book(uuid), public.ai_may_talk(uuid),
  public.ai_new_round(public.ai_conversations, public.ai_settings), public.claim_ai_conversations(uuid, int),
  public.send_ai_message(uuid, text, text, uuid), public.finish_ai_reply(uuid, bigint, text, text, text, text, text),
  public.decide_ai_suggestion(uuid, uuid, uuid, text), public.ai_report(uuid, int)
  from public, anon, authenticated;
grant execute on function
  public.claim_ai_conversations(uuid, int), public.finish_ai_reply(uuid, bigint, text, text, text, text, text),
  public.decide_ai_suggestion(uuid, uuid, uuid, text), public.ai_report(uuid, int)
  to service_role;
grant select, insert, update, delete on public.ai_faq, public.ai_questions to service_role;
