-- MED.IA · Mensagens automáticas sem IA: por situação, etiqueta, horário marcado, falta de resposta e palavra-chave.
-- Tudo começa desligado. As mensagens saem pela conexão do WhatsApp Web (fila de sempre), nunca por aqui direto.

/* ---------- Mensagem automática ---------- */

-- auto: saiu por regra ou lembrete. Não conta como a equipe escrevendo.
alter table public.messages add column auto boolean not null default false;
create index messages_org_id_idx on public.messages (organization_id, id);

create or replace function public.team_wrote(p_contact uuid, p_from timestamptz, p_to timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversations o join public.messages m on m.conversation_id = o.id
     where o.contact_id = p_contact and m.direction = 'out' and not m.ai and not m.auto
       and m.created_at >= p_from and m.created_at <= p_to
       and not exists (select 1 from public.campaign_recipients r where r.message_id = m.id))
$$;

create table public.automation_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  reminder_enabled boolean not null default false,
  reminder_hour int not null default 10 check (reminder_hour between 8 and 19), -- na véspera, a partir desta hora
  reminder_text text not null default 'Olá, {nome}! Aqui é da {clinica}. Lembrete do seu horário: {dia}, às {hora}.'
    check (length(trim(reminder_text)) between 10 and 1000),
  last_message_id bigint not null default 0,          -- até onde as mensagens recebidas já foram lidas
  next_at timestamptz not null default '-infinity',   -- ritmo do que a clínica inicia
  updated_at timestamptz not null default now()
);

create table public.appointment_reminders (
  appointment_id uuid not null references public.appointments (id) on delete cascade,
  starts_at timestamptz not null, -- remarcou: vale outro lembrete
  organization_id uuid not null references public.organizations (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  message_id bigint references public.messages (id) on delete set null,
  sent_at timestamptz not null default now(),
  answer text check (answer in ('confirmou', 'remarcar')),
  answered_at timestamptz,
  primary key (appointment_id, starts_at)
);
create index appointment_reminders_contact on public.appointment_reminders (contact_id, sent_at);
create index appointment_reminders_org on public.appointment_reminders (organization_id, sent_at);

/* ---------- Regras ---------- */

create table public.automation_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 80),
  active boolean not null default false,
  active_since timestamptz,
  -- Quando
  kind text not null check (kind in ('palavra', 'primeira', 'etiqueta', 'sem_resposta', 'status', 'agendamento')),
  keywords text[] not null default '{}' check (cardinality(keywords) <= 20),
  new_only boolean not null default true,       -- primeira: só quem nunca conversou
  tag_id uuid references public.tags (id) on delete set null,
  label_id uuid references public.whatsapp_labels (id) on delete set null,
  wait_hours int not null default 24 check (wait_hours between 1 and 168),
  only_status public.contact_status,            -- sem_resposta: só nesta coluna do quadro
  on_status public.contact_status,              -- status: ao entrar nesta situação
  on_appointment text check (on_appointment in ('marcado', 'cancelado', 'faltou', 'concluido')),
  -- O que fazer
  message text check (length(trim(message)) between 1 and 1000),
  add_tag_id uuid references public.tags (id) on delete set null,
  set_status public.contact_status,
  assign_to uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind <> 'status' or on_status is not null),
  check (kind <> 'agendamento' or on_appointment is not null)
);
create index automation_rules_org on public.automation_rules (organization_id, kind) where active;

-- Quem já estava na etiqueta quando a regra foi ligada, ou já passou por ela: não recebe de novo.
create table public.automation_seen (
  rule_id uuid not null references public.automation_rules (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  primary key (rule_id, contact_id)
);
create table public.automation_runs (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  rule_id uuid not null references public.automation_rules (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  ref bigint,                                                             -- a mensagem que disparou
  appointment_id uuid references public.appointments (id) on delete set null,
  message_id bigint references public.messages (id) on delete set null,   -- a mensagem que saiu
  created_at timestamptz not null default now()
);
create index automation_runs_rule on public.automation_runs (rule_id, created_at);
create index automation_runs_contact on public.automation_runs (contact_id, created_at);
create index automation_runs_org on public.automation_runs (organization_id, created_at);

-- Mudou a situação do contato ou do horário: espera um minuto (alguém pode ter clicado errado) e confere de novo.
create table public.automation_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  rule_id uuid not null references public.automation_rules (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  appointment_id uuid references public.appointments (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique nulls not distinct (rule_id, contact_id, appointment_id)
);
create index automation_events_org on public.automation_events (organization_id, created_at);

alter table public.automation_events enable row level security;
alter table public.automation_settings enable row level security;
alter table public.appointment_reminders enable row level security;
alter table public.automation_rules enable row level security;
alter table public.automation_seen enable row level security;
alter table public.automation_runs enable row level security;
revoke all on public.automation_settings, public.appointment_reminders, public.automation_rules, public.automation_seen, public.automation_runs, public.automation_events
  from anon, authenticated;
grant select on public.appointment_reminders to authenticated;
create policy appointment_reminders_select on public.appointment_reminders for select to authenticated
  using (public.is_member(organization_id));
create policy appointment_reminders_doctor on public.appointment_reminders as restrictive for select to authenticated
  using ((select public.my_doctor_org()) is distinct from organization_id
         or exists (select 1 from public.appointments a where a.id = appointment_id));
grant select, insert, update, delete on public.automation_settings, public.automation_rules to service_role;
grant select on public.automation_runs, public.appointment_reminders to service_role;

-- Tudo da mesma clínica, até 20 regras e a foto da etiqueta ao ligar.
create function public.check_automation_rule() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.tags t where t.id in (new.tag_id, new.add_tag_id) and t.organization_id <> new.organization_id)
     or exists (select 1 from public.whatsapp_labels l where l.id = new.label_id and l.organization_id <> new.organization_id)
     or (new.assign_to is not null and not exists (select 1 from public.memberships m where m.user_id = new.assign_to and m.organization_id = new.organization_id)) then
    raise exception 'cross_org_reference' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' then
    perform 1 from public.organizations where id = new.organization_id for no key update;
    if (select count(*) from public.automation_rules where organization_id = new.organization_id) >= 20 then
      raise exception 'rule_limit' using errcode = 'P0001';
    end if;
  end if;
  if new.active and (tg_op = 'INSERT' or not old.active) then new.active_since := now(); end if;
  return new;
end $$;
create trigger automation_rules_check before insert or update of active, tag_id, label_id, add_tag_id, assign_to on public.automation_rules
  for each row execute function public.check_automation_rule();

create function public.automation_rule_seen() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Salvar sem trocar a etiqueta não pula quem acabou de ganhá-la.
  if tg_op = 'UPDATE' and old.active and old.kind = 'etiqueta'
     and new.tag_id is not distinct from old.tag_id and new.label_id is not distinct from old.label_id then
    return null;
  end if;
  insert into public.automation_seen (rule_id, contact_id)
    select new.id, x.contact_id from (
      select contact_id from public.contact_tags where tag_id = new.tag_id
      union select contact_id from public.contact_whatsapp_labels where label_id = new.label_id) x
  on conflict do nothing;
  return null;
end $$;
create trigger automation_rules_seen after insert or update of active, tag_id, label_id on public.automation_rules
  for each row when (new.active and new.kind = 'etiqueta') execute function public.automation_rule_seen();

-- O que uma automação muda não dispara outra: evita uma chamar a outra sem parar.
create function public.automation_contact_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('medai.auto', true) = '1' then return null; end if;
  insert into public.automation_events (organization_id, rule_id, contact_id)
    select new.organization_id, u.id, new.id from public.automation_rules u
     where u.organization_id = new.organization_id and u.active and u.kind = 'status' and u.on_status = new.status
  on conflict (rule_id, contact_id, appointment_id) do update set created_at = now();
  return null;
end $$;
create trigger contacts_automation after update of status on public.contacts
  for each row when (new.status <> old.status) execute function public.automation_contact_event();

create function public.automation_appointment_event() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.status = old.status then return null; end if;
  insert into public.automation_events (organization_id, rule_id, contact_id, appointment_id)
    select new.organization_id, u.id, new.contact_id, new.id from public.automation_rules u
     where u.organization_id = new.organization_id and u.active and u.kind = 'agendamento'
       and u.on_appointment = case when tg_op = 'INSERT' and new.status = 'agendado' then 'marcado' else new.status::text end
  on conflict (rule_id, contact_id, appointment_id) do update set created_at = now();
  return null;
end $$;
create trigger appointments_automation after insert or update of status on public.appointments
  for each row execute function public.automation_appointment_event();

/* ---------- Texto ---------- */

-- Sem acento, sem pontuação, em minúsculas e com um espaço só.
create function public.plain_text(p text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select trim(regexp_replace(translate(lower(coalesce(p, '')), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9]+', ' ', 'g'))
$$;

-- Palavra inteira em qualquer ponto da mensagem. Com 1 ou 2 letras ("1", "ok"), só quando é a mensagem toda.
create function public.keyword_match(p_body text, p_keywords text[]) returns boolean
language sql immutable set search_path = '' as $$
  select exists (
    select 1 from (select public.plain_text(p_body) as t) b, unnest(p_keywords) k cross join lateral (select public.plain_text(k) as w) x
     where x.w <> '' and case when length(x.w) <= 2 then b.t = x.w else ' ' || b.t || ' ' like '% ' || x.w || ' %' end)
$$;

-- {nome}, {clinica}, {dia} e {hora}. Sem nome de verdade, "Olá, {nome}!" vira "Olá!".
create function public.automation_text(p_body text, p_org uuid, p_contact uuid, p_starts timestamptz) returns text
language plpgsql stable security definer set search_path = '' as $$
declare v_name text; v text := p_body; l timestamp := p_starts at time zone 'America/Sao_Paulo';
begin
  select case when name ~ '^WhatsApp \d{4}$' then null
              else coalesce((select w from regexp_split_to_table(trim(name), '\s+') w where w !~ '\.$' limit 1), split_part(trim(name), ' ', 1)) end
    into v_name from public.contacts where id = p_contact;
  if coalesce(v_name, '') = '' then v := regexp_replace(v, ',?\s*\{nome\}', '', 'g'); else v := replace(v, '{nome}', v_name); end if;
  v := replace(v, '{clinica}', (select name from public.organizations where id = p_org));
  if l is not null then
    v := replace(replace(v, '{hora}', to_char(l, 'HH24:MI')), '{dia}',
      (array['segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado', 'domingo'])[extract(isodow from l)::int]
        || to_char(l, ', DD/MM'));
  end if;
  return trim(v);
end $$;

/* ---------- Execução ---------- */

-- Põe na fila, na conversa aberta ou em uma nova já concluída. As não lidas continuam: a equipe precisa ver.
create function public.send_auto_message(p_org uuid, p_contact uuid, p_body text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_conv uuid; v_msg bigint;
begin
  select id into v_conv from public.conversations where contact_id = p_contact and status = 'open';
  if v_conv is null then
    insert into public.conversations (organization_id, contact_id, status, last_preview) values (p_org, p_contact, 'closed', left(p_body, 140))
    returning id into v_conv;
  else
    update public.conversations set last_message_at = now(), last_preview = left(p_body, 140) where id = v_conv;
  end if;
  insert into public.messages (organization_id, conversation_id, direction, kind, body, status, channel, auto)
  values (p_org, v_conv, 'out', 'text', p_body, 'queued', 'web', true) returning id into v_msg;
  return v_msg;
end $$;

-- p_talk: pode mandar mensagem. As outras ações valem sempre. Devolve a mensagem que saiu.
create function public.apply_automation_rule(
  r public.automation_rules, p_contact uuid, p_ref bigint, p_talk boolean, p_appointment uuid default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_msg bigint;
begin
  if p_talk and r.message is not null then
    v_msg := public.send_auto_message(r.organization_id, p_contact, public.automation_text(r.message, r.organization_id, p_contact,
      (select starts_at from public.appointments where id = p_appointment)));
  end if;
  if r.add_tag_id is not null then
    insert into public.contact_tags (contact_id, tag_id, organization_id) values (p_contact, r.add_tag_id, r.organization_id) on conflict do nothing;
  end if;
  if r.set_status is not null then
    perform set_config('medai.auto', '1', true);
    update public.contacts set status = r.set_status where id = p_contact and status <> r.set_status;
    perform set_config('medai.auto', '', true);
  end if;
  -- Quem já é responsável continua.
  if r.assign_to is not null and exists (select 1 from public.memberships where user_id = r.assign_to and organization_id = r.organization_id) then
    update public.conversations set assignee_id = r.assign_to where contact_id = p_contact and status = 'open' and assignee_id is null;
  end if;
  insert into public.automation_runs (organization_id, rule_id, contact_id, ref, message_id, appointment_id)
  values (r.organization_id, r.id, p_contact, p_ref, v_msg, p_appointment);
  return v_msg;
end $$;

-- Resposta a um lembrete. true: era resposta e já foi tratada.
create function public.answer_reminder(p_org uuid, p_contact uuid, p_body text, p_at timestamptz) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  t text := public.plain_text(p_body); v_answer text; v_first timestamptz;
  v_explicit boolean := t ~ '^((quero|preciso|gostaria de|vou precisar) )?(remarcar|desmarcar|cancelar)$';
begin
  v_answer := case
    when t ~ '^(1|s|ok|sim|(sim )?(confirmo|confirmado|confirmada|confirmar|pode confirmar|estarei ai|estarei la)( sim)?)$' then 'confirmou'
    when v_explicit or t ~ '^(2|n|nao|nao (posso|vou|poderei|consigo|vou poder|vou conseguir)( ir)?)$' then 'remarcar' end;
  if v_answer is null then return false; end if;
  with x as (
    update public.appointment_reminders r set answer = v_answer, answered_at = now()
      from public.appointments a
     where r.contact_id = p_contact and r.organization_id = p_org and a.id = r.appointment_id and a.starts_at = r.starts_at
       and a.starts_at > now() and a.status in ('agendado', 'confirmado') and r.sent_at <= p_at + interval '1 minute'
       -- Já tinha confirmado e mudou de ideia: só com a palavra clara.
       and (r.answer is null or (v_explicit and r.answer = 'confirmou'))
    returning a.id, a.starts_at
  ), y as (
    update public.appointments a set status = case v_answer when 'confirmou' then 'confirmado' else 'agendado' end::public.appointment_status
      from x where a.id = x.id
  )
  select min(starts_at) into v_first from x;
  if v_first is null then return false; end if;
  -- "Cancelar" aqui é sobre o horário, não um pedido para sair das mensagens.
  if t = 'cancelar' then
    update public.contacts set opt_out = false where id = p_contact and opt_out and opt_out_at > now() - interval '10 minutes';
  end if;
  perform public.send_auto_message(p_org, p_contact, public.automation_text(
    case v_answer when 'confirmou' then 'Confirmado! Esperamos você {dia}, às {hora}.'
                  else 'Tudo bem. A equipe vai falar com você para escolher outro horário.' end, p_org, p_contact, v_first));
  return true;
end $$;

-- Chamada a cada troca com o WhatsApp. Sem nada ligado, só confere e sai.
create function public.run_automations(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.automation_settings; m record; r public.automation_rules; x record; a record;
  v_top bigint; v_msg bigint; v_can boolean; v_today date; v_hour int; v_first boolean; v_never boolean;
begin
  -- Uma por vez: duas trocas ao mesmo tempo não mandam duas mensagens.
  select * into s from public.automation_settings where organization_id = p_org for update skip locked;
  if not found then return; end if;
  select coalesce(max(id), 0) into v_top from public.messages where organization_id = p_org;

  /* 1. O que as pessoas escreveram desde a última vez */
  for m in
    select msg.id, msg.body, msg.created_at, cv.contact_id, ct.opt_out
      from public.messages msg
      join public.conversations cv on cv.id = msg.conversation_id
      join public.contacts ct on ct.id = cv.contact_id
     where msg.organization_id = p_org and msg.id > s.last_message_id and msg.id <= v_top
       and msg.direction = 'in' and msg.created_at > now() - interval '12 hours'
     order by msg.id
  loop
    continue when public.answer_reminder(p_org, m.contact_id, m.body, m.created_at);
    continue when m.created_at < now() - interval '1 hour'; -- WhatsApp ficou fora do ar: responder agora confunde
    select not exists (select 1 from public.messages o join public.conversations oc on oc.id = o.conversation_id
                        where oc.contact_id = m.contact_id and o.id <> m.id and o.direction <> 'system'
                          and o.created_at <= m.created_at and o.created_at > m.created_at - interval '12 hours' and o.id < m.id),
           not public.from_phone_book(m.contact_id)
             and not exists (select 1 from public.messages o join public.conversations oc on oc.id = o.conversation_id
                              where oc.contact_id = m.contact_id and o.direction <> 'system' and o.id < m.id)
      into v_first, v_never;
    -- Uma regra por mensagem: palavra-chave antes da saudação.
    select * into r from public.automation_rules u
     where u.organization_id = p_org and u.active and m.created_at >= u.active_since - interval '1 minute'
       and ((u.kind = 'palavra' and public.keyword_match(m.body, u.keywords))
            or (u.kind = 'primeira' and case when u.new_only then v_never else v_first end))
     order by (u.kind = 'palavra') desc, u.created_at limit 1;
    continue when not found;
    -- A mesma regra em seguida, para a mesma pessoa, é repetição (ou outro robô do outro lado).
    continue when exists (select 1 from public.automation_runs where rule_id = r.id and contact_id = m.contact_id and created_at > now() - interval '10 minutes');
    perform public.apply_automation_rule(r, m.contact_id, m.id,
      not m.opt_out
      and not public.team_wrote(m.contact_id, now() - interval '1 hour', 'infinity') -- a equipe está na conversa
      and (select count(*) from public.automation_runs where contact_id = m.contact_id and message_id is not null and created_at > now() - interval '24 hours') < 8);
  end loop;
  if v_top > s.last_message_id then update public.automation_settings set last_message_id = v_top where organization_id = p_org; end if;

  /* 2. O que a clínica inicia: no máximo uma mensagem por vez, com intervalo, de dia e até 100 em 24 horas */
  if s.next_at > now() then return; end if;
  v_today := (now() at time zone 'America/Sao_Paulo')::date;
  v_hour := extract(hour from now() at time zone 'America/Sao_Paulo');
  v_can := v_hour between 8 and 19
    and (select count(*) from public.appointment_reminders where organization_id = p_org and sent_at > now() - interval '24 hours')
      + (select count(*) from public.automation_runs z join public.automation_rules q on q.id = z.rule_id
          where z.organization_id = p_org and z.message_id is not null and q.kind in ('etiqueta', 'sem_resposta', 'status', 'agendamento')
            and z.created_at > now() - interval '24 hours') < 100;

  -- Lembrete da véspera
  if v_can and s.reminder_enabled and v_hour >= s.reminder_hour then
    select ap.id, ap.starts_at, ap.contact_id into a
      from public.appointments ap join public.contacts ct on ct.id = ap.contact_id
     where ap.organization_id = p_org and ap.status = 'agendado' and not ct.opt_out
       and ap.starts_at >= (v_today + 1)::timestamp at time zone 'America/Sao_Paulo'
       and ap.starts_at < (v_today + 2)::timestamp at time zone 'America/Sao_Paulo'
       and ap.updated_at < now() - interval '2 hours' -- acabou de marcar: não precisa de lembrete agora
       and not exists (select 1 from public.appointment_reminders z where z.appointment_id = ap.id and z.starts_at = ap.starts_at)
     order by ap.starts_at, ap.id limit 1;
    if found then
      v_msg := public.send_auto_message(p_org, a.contact_id, public.automation_text(s.reminder_text, p_org, a.contact_id, a.starts_at)
        || E'\n\nResponda *1* para confirmar ou *2* para remarcar.');
      insert into public.appointment_reminders (appointment_id, starts_at, organization_id, contact_id, message_id)
      values (a.id, a.starts_at, p_org, a.contact_id, v_msg);
      v_can := false;
    end if;
  end if;

  -- Mudou a situação do contato ou do horário, e continua assim
  delete from public.automation_events where organization_id = p_org and created_at < now() - interval '24 hours';
  for x in
    select e.id, e.rule_id, e.contact_id, e.appointment_id, u.message is not null as talks, ct.opt_out,
           exists (select 1 from public.automation_runs z where z.rule_id = e.rule_id and z.contact_id = e.contact_id
                    and z.appointment_id is not distinct from e.appointment_id and z.created_at > now() - interval '24 hours') as again
      from public.automation_events e
      join public.automation_rules u on u.id = e.rule_id and u.active and e.created_at >= u.active_since
      join public.contacts ct on ct.id = e.contact_id
      left join public.appointments ap on ap.id = e.appointment_id
     where e.organization_id = p_org and e.created_at < now() - interval '1 minute'
       and case
         when u.kind = 'status' then ct.status = u.on_status
         when u.on_appointment = 'marcado' then ap.status in ('agendado', 'confirmado') and ap.starts_at > now()
         when u.on_appointment = 'cancelado' then ap.status = 'cancelado' and ap.starts_at > now()
         -- Acertar a agenda de dias atrás não manda mensagem.
         else ap.status::text = u.on_appointment and ap.starts_at between now() - interval '3 days' and now() + interval '1 day' end
     order by e.id limit 300
  loop
    continue when x.talks and not x.opt_out and not x.again and not v_can; -- fica para a próxima vez
    delete from public.automation_events where id = x.id;
    continue when x.again;
    select * into r from public.automation_rules where id = x.rule_id;
    if public.apply_automation_rule(r, x.contact_id, null, not x.opt_out, x.appointment_id) is not null then v_can := false; end if;
  end loop;

  -- Ganhou a etiqueta
  for x in
    select u.id as rule_id, u.message is not null as talks, e.contact_id, ct.opt_out
      from public.automation_rules u
      cross join lateral (
        select t.contact_id from public.contact_tags t where t.tag_id = u.tag_id
        union select l.contact_id from public.contact_whatsapp_labels l where l.label_id = u.label_id) e
      join public.contacts ct on ct.id = e.contact_id
     where u.organization_id = p_org and u.active and u.kind = 'etiqueta'
       and not exists (select 1 from public.automation_seen z where z.rule_id = u.id and z.contact_id = e.contact_id)
     order by u.created_at limit 300
  loop
    continue when x.talks and not x.opt_out and not v_can; -- fica para a próxima vez
    select * into r from public.automation_rules where id = x.rule_id;
    insert into public.automation_seen (rule_id, contact_id) values (x.rule_id, x.contact_id) on conflict do nothing;
    if public.apply_automation_rule(r, x.contact_id, null, not x.opt_out) is not null then v_can := false; end if;
  end loop;

  -- Parou de responder: a última palavra foi da clínica. No máximo duas retomadas por silêncio.
  for x in
    select u.id as rule_id, u.message is not null as talks, cv.contact_id, ct.opt_out, l.id as ref
      from public.automation_rules u
      join public.conversations cv on cv.organization_id = u.organization_id and cv.status = 'open' and cv.last_inbound_at is not null
      join public.contacts ct on ct.id = cv.contact_id and (u.only_status is null or ct.status = u.only_status)
      cross join lateral (
        select o.id, o.direction, o.status, o.created_at from public.messages o
         where o.conversation_id = cv.id and o.direction <> 'system' and not o.auto order by o.created_at desc, o.id desc limit 1) l
     where u.organization_id = p_org and u.active and u.kind = 'sem_resposta'
       and l.direction = 'out' and l.status <> 'failed' and l.created_at > u.active_since
       and l.created_at < now() - make_interval(hours => u.wait_hours)
       and l.created_at > now() - make_interval(hours => u.wait_hours + 48)
       and not exists (select 1 from public.campaign_recipients c where c.message_id = l.id)
       and not exists (select 1 from public.automation_runs z where z.contact_id = cv.contact_id and z.rule_id = u.id and z.ref = l.id)
       and (select count(*) from public.automation_runs z where z.contact_id = cv.contact_id and z.ref = l.id and z.message_id is not null) < 2
       and not exists (select 1 from public.appointments ap where ap.contact_id = cv.contact_id and ap.starts_at > now() and ap.status in ('agendado', 'confirmado'))
     order by u.wait_hours, l.created_at limit 300
  loop
    continue when x.talks and not x.opt_out and not v_can;
    select * into r from public.automation_rules where id = x.rule_id;
    if public.apply_automation_rule(r, x.contact_id, x.ref, not x.opt_out) is not null then v_can := false; end if;
  end loop;

  update public.automation_settings set next_at = now() + interval '40 seconds' + random() * interval '35 seconds' where organization_id = p_org;
end $$;

revoke execute on function
  public.check_automation_rule(), public.automation_rule_seen(), public.plain_text(text), public.keyword_match(text, text[]),
  public.automation_text(text, uuid, uuid, timestamptz), public.send_auto_message(uuid, uuid, text),
  public.apply_automation_rule(public.automation_rules, uuid, bigint, boolean, uuid),
  public.automation_contact_event(), public.automation_appointment_event(),
  public.answer_reminder(uuid, uuid, text, timestamptz), public.run_automations(uuid)
  from public, anon, authenticated;
grant execute on function public.run_automations(uuid) to service_role;
