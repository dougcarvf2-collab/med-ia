-- Teste das automações: lembrete com resposta e regras. Rode depois das migrações 0001 a 0014. Termina em ROLLBACK. Falha = "FALHOU: ...".
begin;

insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-owner@teste.local'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b-owner@teste.local');
insert into public.organizations (id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Clinica A'), ('bbbbbbbb-0000-0000-0000-000000000001', 'Clinica B');
insert into public.memberships (organization_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'owner');

create function pg_temp.person(p text, n text default 'Ana Lima') returns uuid language sql as $$
  insert into public.contacts (organization_id, name, phone) values ('aaaaaaaa-0000-0000-0000-000000000001', n, p) returning id $$;
create function pg_temp.said(c uuid, d text, b text, ago interval) returns bigint language plpgsql as $$
declare v uuid; m bigint;
begin
  select id into v from public.conversations where contact_id = c and status = 'open';
  if v is null then insert into public.conversations (organization_id, contact_id) values ('aaaaaaaa-0000-0000-0000-000000000001', c) returning id into v; end if;
  insert into public.messages (organization_id, conversation_id, direction, body, channel, created_at)
  values ('aaaaaaaa-0000-0000-0000-000000000001', v, d, b, 'web', now() - ago) returning id into m;
  if d = 'in' then update public.conversations set last_inbound_at = now() - ago where id = v; end if;
  return m;
end $$;
-- Roda sem esperar o ritmo entre mensagens.
create function pg_temp.run() returns void language sql as $$
  update public.automation_settings set next_at = '-infinity';
  select public.run_automations('aaaaaaaa-0000-0000-0000-000000000001') $$;
create function pg_temp.autos(c uuid) returns text language sql as $$
  select coalesce(string_agg(m.body, '|' order by m.id), '') from public.messages m join public.conversations v on v.id = m.conversation_id
   where v.contact_id = c and m.auto $$;
create function pg_temp.fails(q text, e text) returns boolean language plpgsql as $$
begin execute q; return false; exception when others then return sqlerrm like '%' || e || '%'; end $$;

do $$
declare
  a constant uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; u constant uuid := '00000000-0000-0000-0000-0000000000a1';
  tomorrow constant timestamptz := (date_trunc('day', now() at time zone 'America/Sao_Paulo') + interval '1 day 14 hours') at time zone 'America/Sao_Paulo';
  day boolean := extract(hour from now() at time zone 'America/Sao_Paulo') between 8 and 19;
  c uuid; d uuid; e uuid; ap uuid; t uuid; t2 uuid; r1 uuid; r2 uuid; n int;
begin
  c := pg_temp.person('5581900000001');

  /* Desligado não faz nada */
  perform pg_temp.said(c, 'in', 'qual o endereço?', interval '1 minute');
  perform public.run_automations(a);
  if pg_temp.autos(c) <> '' then raise exception 'FALHOU: respondeu desligado'; end if;

  /* Palavra-chave */
  insert into public.automation_settings (organization_id) values (a);
  insert into public.tags (organization_id, name) values (a, 'Endereço') returning id into t;
  insert into public.automation_rules (organization_id, name, active, kind, keywords, message, add_tag_id, set_status, assign_to)
  values (a, 'Endereço', true, 'palavra', '{endereço,2}', 'Olá, {nome}! Rua X, {clinica}.', t, 'em_atendimento', u) returning id into r1;
  perform pg_temp.run();
  if pg_temp.autos(c) <> 'Olá, Ana! Rua X, Clinica A.' then raise exception 'FALHOU: palavra-chave: %', pg_temp.autos(c); end if;
  if not exists (select 1 from public.contact_tags where contact_id = c and tag_id = t)
     or (select status from public.contacts where id = c) <> 'em_atendimento'
     or (select assignee_id from public.conversations where contact_id = c) <> u then raise exception 'FALHOU: ações da regra'; end if;
  perform pg_temp.run();
  perform pg_temp.said(c, 'in', 'ENDERECO!', interval '0');
  perform pg_temp.run();
  if (select count(*) from public.automation_runs) <> 1 then raise exception 'FALHOU: repetiu a regra em seguida'; end if;
  if public.keyword_match('são 12 pessoas', '{2}') or public.keyword_match('enderecos', '{endereço}') or not public.keyword_match(' 2. ', '{2}')
     or not public.keyword_match('Qual o Endereço, por favor?', '{endereco}') then raise exception 'FALHOU: casamento de palavra'; end if;
  -- Equipe na conversa, pedido de sair e mensagem velha: sem resposta.
  d := pg_temp.person('5581900000002', 'WhatsApp 0002');
  perform pg_temp.said(d, 'out', 'Oi, sou da equipe', interval '10 minutes');
  perform pg_temp.said(d, 'in', 'endereço', interval '0');
  e := pg_temp.person('5581900000003');
  update public.contacts set opt_out = true where id = e;
  perform pg_temp.said(e, 'in', 'endereço', interval '0');
  perform pg_temp.run();
  if pg_temp.autos(d) || pg_temp.autos(e) <> '' then raise exception 'FALHOU: falou por cima da equipe ou com quem saiu'; end if;
  e := pg_temp.person('5581900000004');
  perform pg_temp.said(e, 'in', 'endereço', interval '2 hours');
  perform pg_temp.run();
  if pg_temp.autos(e) <> '' then raise exception 'FALHOU: respondeu mensagem velha'; end if;

  /* Primeira mensagem */
  insert into public.automation_rules (organization_id, name, active, kind, message) values (a, 'Boas-vindas', true, 'primeira', 'Olá, {nome}! Bem-vindo.');
  e := pg_temp.person('5581900000005', 'WhatsApp 0005');
  perform pg_temp.said(e, 'in', 'oi', interval '0'); perform pg_temp.said(e, 'in', 'bom dia', interval '0');
  perform pg_temp.said(d, 'in', 'oi', interval '0');
  perform pg_temp.run();
  if pg_temp.autos(e) <> 'Olá! Bem-vindo.' or pg_temp.autos(d) <> '' then raise exception 'FALHOU: saudação: %', pg_temp.autos(e); end if;
  perform pg_temp.said(e, 'in', '2', interval '0'); -- opção do menu, depois da mensagem automática
  perform pg_temp.run();
  if pg_temp.autos(e) not like '%|Olá! Rua X%' then raise exception 'FALHOU: opção do menu'; end if;
  if public.team_wrote(e, '-infinity', 'infinity') then raise exception 'FALHOU: mensagem automática contou como equipe'; end if;

  /* Lembrete */
  update public.automation_settings set reminder_enabled = true, reminder_hour = 8;
  insert into public.appointments (organization_id, contact_id, starts_at, created_by) values (a, c, tomorrow, u) returning id into ap;
  if day then
    perform pg_temp.run();
    if exists (select 1 from public.appointment_reminders) then raise exception 'FALHOU: lembrou quem acabou de marcar'; end if;
  end if;
  alter table public.appointments disable trigger appointments_org;
  update public.appointments set updated_at = now() - interval '1 day' where id = ap;
  alter table public.appointments enable trigger appointments_org;
  if day then
    perform pg_temp.run(); perform pg_temp.run();
    if (select count(*) from public.appointment_reminders) <> 1 or pg_temp.autos(c) not like '%às 14:00.%Responda *1*%' then raise exception 'FALHOU: lembrete: %', pg_temp.autos(c); end if;
  else
    insert into public.appointment_reminders (appointment_id, starts_at, organization_id, contact_id) values (ap, tomorrow, a, c);
  end if;
  perform pg_temp.said(c, 'in', 'Que horas mesmo?', interval '0');
  perform pg_temp.run();
  if (select answer from public.appointment_reminders) is not null then raise exception 'FALHOU: leu pergunta como resposta'; end if;
  perform pg_temp.said(c, 'in', 'Sim, confirmo!', interval '0');
  perform pg_temp.run();
  if (select status from public.appointments where id = ap) <> 'confirmado' or pg_temp.autos(c) not like '%Confirmado! Esperamos você%' then raise exception 'FALHOU: confirmação'; end if;
  update public.contacts set opt_out = true where id = c; -- o que o site faz ao receber "cancelar"
  perform pg_temp.said(c, 'in', 'cancelar', interval '0');
  perform pg_temp.run();
  if (select answer || status from public.appointment_reminders r join public.appointments x on x.id = r.appointment_id) <> 'remarcaragendado'
     or (select opt_out from public.contacts where id = c) then raise exception 'FALHOU: pedido para remarcar'; end if;
  perform pg_temp.said(e, 'in', 'sim', interval '0');
  perform pg_temp.run();
  if (select count(*) from public.appointment_reminders where answer = 'confirmou') <> 0 then raise exception 'FALHOU: resposta de outra pessoa'; end if;
  update public.automation_settings set reminder_enabled = false;

  /* Etiqueta: só quem ganhar depois de ligar */
  insert into public.tags (organization_id, name) values (a, 'Retorno') returning id into t2;
  insert into public.contact_tags (contact_id, tag_id, organization_id) values (c, t2, a);
  insert into public.automation_rules (organization_id, name, active, kind, tag_id, set_status) values (a, 'Retorno', true, 'etiqueta', t2, 'paciente') returning id into r2;
  insert into public.contact_tags (contact_id, tag_id, organization_id) values (d, t2, a);
  perform pg_temp.run();
  if (select status from public.contacts where id = d) <> 'paciente' or (select status from public.contacts where id = c) = 'paciente' then raise exception 'FALHOU: etiqueta'; end if;
  update public.contacts set status = 'novo' where id = d;
  delete from public.contact_tags where contact_id = d and tag_id = t2;
  insert into public.contact_tags (contact_id, tag_id, organization_id) values (d, t2, a);
  perform pg_temp.run();
  if (select status from public.contacts where id = d) <> 'novo' then raise exception 'FALHOU: etiqueta repetiu para a mesma pessoa'; end if;

  /* Parou de responder */
  delete from public.automation_rules;
  insert into public.automation_rules (organization_id, name, active, kind, wait_hours, message, only_status)
  values (a, 'Retomar', true, 'sem_resposta', 24, 'Olá, {nome}! Ainda posso ajudar?', 'novo');
  update public.automation_rules set active_since = now() - interval '10 days';
  d := pg_temp.person('5581900000006'); e := pg_temp.person('5581900000007');
  perform pg_temp.said(d, 'in', 'quero marcar', interval '27 hours'); perform pg_temp.said(d, 'out', 'qual dia?', interval '25 hours');
  perform pg_temp.said(e, 'in', 'quero marcar', interval '25 hours');
  perform pg_temp.run(); perform pg_temp.run();
  if day then
    if pg_temp.autos(d) <> 'Olá, Ana! Ainda posso ajudar?' then raise exception 'FALHOU: retomada: %', pg_temp.autos(d); end if;
  elsif pg_temp.autos(d) <> '' then raise exception 'FALHOU: retomou de noite'; end if;
  if pg_temp.autos(e) <> '' then raise exception 'FALHOU: retomou quem espera a clínica'; end if;

  /* Situação do contato */
  delete from public.automation_rules; delete from public.automation_runs;
  insert into public.automation_rules (organization_id, name, active, kind, on_status, message, set_status) values
    (a, 'Virou paciente', true, 'status', 'paciente', 'Bem-vindo, {nome}!', 'inativo'), (a, 'Virou inativo', true, 'status', 'inativo', 'Até logo.', 'paciente');
  update public.automation_rules set active_since = now() - interval '1 day';
  d := pg_temp.person('5581900000008'); e := pg_temp.person('5581900000009');
  update public.contacts set status = 'paciente' where id in (d, e);
  update public.contacts set status = 'novo' where id = e; -- clique errado, desfeito
  perform pg_temp.run();
  if pg_temp.autos(d) <> '' then raise exception 'FALHOU: situação sem esperar um minuto'; end if;
  update public.automation_events set created_at = now() - interval '2 minutes';
  perform pg_temp.run(); perform pg_temp.run();
  if pg_temp.autos(e) <> '' then raise exception 'FALHOU: situação desfeita'; end if;
  if day then
    if pg_temp.autos(d) <> 'Bem-vindo, Ana!' or (select status from public.contacts where id = d) <> 'inativo' then raise exception 'FALHOU: situação: %', pg_temp.autos(d); end if;
    if exists (select 1 from public.automation_events where contact_id = d) then raise exception 'FALHOU: uma automação chamou a outra'; end if;
    update public.contacts set status = 'paciente' where id = d;
    update public.automation_events set created_at = now() - interval '2 minutes';
    perform pg_temp.run();
    if pg_temp.autos(d) <> 'Bem-vindo, Ana!' then raise exception 'FALHOU: repetiu a situação no mesmo dia'; end if;
  elsif pg_temp.autos(d) <> '' then raise exception 'FALHOU: situação de noite'; end if;

  /* Situação do horário */
  delete from public.automation_rules;
  insert into public.automation_rules (organization_id, name, active, kind, on_appointment, message) values
    (a, 'Marcou', true, 'agendamento', 'marcado', 'Marcado: {dia}, às {hora}.'), (a, 'Faltou', true, 'agendamento', 'faltou', 'Sentimos sua falta.');
  update public.automation_rules set active_since = now() - interval '1 day';
  insert into public.appointments (organization_id, contact_id, starts_at, created_by) values (a, d, tomorrow, u);
  insert into public.appointments (organization_id, contact_id, starts_at, created_by) values (a, e, now() - interval '2 hours', u);
  update public.appointments set status = 'faltou' where contact_id = e;
  insert into public.appointments (organization_id, contact_id, starts_at, created_by) values (a, c, now() - interval '20 days', u) returning id into ap;
  update public.appointments set status = 'faltou' where id = ap; -- acerto antigo da agenda
  n := length(pg_temp.autos(c));
  update public.automation_events set created_at = now() - interval '2 minutes';
  perform pg_temp.run(); perform pg_temp.run(); perform pg_temp.run();
  if day and (pg_temp.autos(d) not like '%Marcado: %, às 14:00.' or pg_temp.autos(e) <> 'Sentimos sua falta.') then raise exception 'FALHOU: horário: % / %', pg_temp.autos(d), pg_temp.autos(e); end if;
  if length(pg_temp.autos(c)) <> n then raise exception 'FALHOU: avisou falta antiga'; end if;

  /* Limites entre clínicas */
  insert into public.tags (organization_id, name) values ('bbbbbbbb-0000-0000-0000-000000000001', 'B') returning id into t;
  if not pg_temp.fails(format('insert into public.automation_rules (organization_id, name, kind, add_tag_id) values (%L,%L,%L,%L)', a, 'xx', 'primeira', t), 'cross_org') then
    raise exception 'FALHOU: usou etiqueta de outra clínica'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
do $$
begin
  if exists (select 1 from public.appointment_reminders) then raise exception 'FALHOU: clínica B leu lembretes da A'; end if;
  begin perform 1 from public.automation_rules; raise exception 'FALHOU: regra legível pelo navegador'; exception when insufficient_privilege then null; end;
  begin perform public.run_automations('aaaaaaaa-0000-0000-0000-000000000001'); raise exception 'FALHOU: navegador rodou automação'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'automacoes ok';
rollback;
