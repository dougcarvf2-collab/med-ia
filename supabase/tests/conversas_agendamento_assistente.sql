-- Teste das conversas do celular, da mensagem agendada e da assistente. Rode depois das migrações 0001 a 0012. Termina em ROLLBACK. Falha = "FALHOU: ...".
begin;

insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-owner@teste.local');
insert into public.organizations (id, name, plan) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Clinica A', 'premium'), ('bbbbbbbb-0000-0000-0000-000000000001', 'Clinica B', 'premium');
insert into public.memberships (organization_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner');
insert into public.whatsapp_web_connections (organization_id, mode, paired_at, phone, state) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'servidor', now(), '5581900000001', 'conectado');
insert into public.contacts (organization_id, name, phone) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'WhatsApp 7777', '5581988887777');

create function pg_temp.msg(id text, o boolean, at timestamptz, body text) returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'out', o, 'at', at, 'kind', 'text', 'body', body, 'status', case when o then 'read' else 'received' end) $$;

/* Conversas do celular */
do $$
declare
  a constant uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  chats jsonb; n int; cv public.conversations;
begin
  chats := jsonb_build_array(
    -- já é contato, salvo com o 9 e com nome provisório
    jsonb_build_object('phone', '558188887777', 'phones', '["558188887777","5581988887777"]'::jsonb, 'name', 'Maria', 'provisional', false, 'unread', 2,
      'messages', jsonb_build_array(pg_temp.msg('i1', false, now() - interval '2 days', 'Oi'), pg_temp.msg('o1', true, now() - interval '1 day', 'Olá, Maria'))),
    jsonb_build_object('phone', '14155550100', 'phones', '["14155550100"]'::jsonb, 'name', 'John', 'provisional', false, 'unread', 0,
      'messages', jsonb_build_array(pg_temp.msg('i2', false, now() - interval '60 days', 'Hello'))));
  perform public.import_whatsapp_chats(a, chats);
  perform public.import_whatsapp_chats(a, chats);
  select count(*) into n from public.messages where organization_id = a;
  if n <> 3 then raise exception 'FALHOU: importação repetida (%)', n; end if;
  if (select string_agg(name, ',' order by name) from public.contacts where organization_id = a) <> 'John,Maria' then
    raise exception 'FALHOU: contatos da importação'; end if;
  select c.* into cv from public.conversations c join public.contacts t on t.id = c.contact_id where t.name = 'Maria';
  if cv.status <> 'open' or cv.unread_count <> 2 or cv.last_preview <> 'Olá, Maria' or cv.last_inbound_at > now() - interval '47 hours' then
    raise exception 'FALHOU: situação da conversa importada'; end if;
  if (select c.status from public.conversations c join public.contacts t on t.id = c.contact_id where t.name = 'John') <> 'closed' then
    raise exception 'FALHOU: conversa parada há mais de 30 dias deveria entrar concluída'; end if;

  -- conversa que já existe: completa o passado sem mexer nas não lidas nem voltar a prévia
  update public.conversations set unread_count = 0 where id = cv.id;
  perform public.import_whatsapp_chats(a, jsonb_build_array(jsonb_build_object('phone', '5581988887777', 'phones', '["5581988887777"]'::jsonb,
    'name', 'Outra', 'provisional', false, 'unread', 9, 'messages', jsonb_build_array(pg_temp.msg('i0', false, now() - interval '9 days', 'Antiga')))));
  select * into cv from public.conversations where id = cv.id;
  if cv.unread_count <> 0 or cv.last_preview <> 'Olá, Maria' or not exists (select 1 from public.contacts where name = 'Maria') then
    raise exception 'FALHOU: importação mudou o que já estava certo'; end if;

  -- clínica sem conexão pelo servidor
  perform public.import_whatsapp_chats('bbbbbbbb-0000-0000-0000-000000000001', chats);
  if exists (select 1 from public.contacts where organization_id = 'bbbbbbbb-0000-0000-0000-000000000001') then
    raise exception 'FALHOU: importou sem conexão'; end if;
end $$;

/* Mensagem agendada */
do $$
declare
  a constant uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  cv uuid; m public.messages;
begin
  select c.id into cv from public.conversations c join public.contacts t on t.id = c.contact_id where t.name = 'Maria';
  insert into public.scheduled_messages (organization_id, conversation_id, body, send_at, created_by) values
    (a, cv, 'Vencida', now() - interval '1 minute', '00000000-0000-0000-0000-0000000000a1'),
    (a, cv, 'Futura', now() + interval '1 hour', null), (a, cv, 'Velha', now() - interval '13 hours', null);
  if not (select has_work from public.claim_whatsapp_sessions('11111111-0000-0000-0000-000000000001', 5) where organization_id = a) then
    raise exception 'FALHOU: agendada vencida não acordou o conector'; end if;
  perform public.queue_scheduled_messages(a);
  perform public.queue_scheduled_messages(a);
  select * into strict m from public.messages where conversation_id = cv and status = 'queued';
  if m.body <> 'Vencida' or m.channel <> 'web' or m.sender_id is null then raise exception 'FALHOU: fila da agendada'; end if;
  if (select string_agg(status, ',' order by body) from public.scheduled_messages) <> 'agendada,falhou,enviada' then
    raise exception 'FALHOU: situação das agendadas'; end if;
  begin
    insert into public.scheduled_messages (organization_id, conversation_id, body, send_at) values ('bbbbbbbb-0000-0000-0000-000000000001', cv, 'x', now());
    raise exception 'FALHOU: agendou em conversa de outra clínica';
  exception when raise_exception then if sqlerrm like 'FALHOU%' then raise; end if; end;
end $$;

/* Assistente */
do $$
declare
  a constant uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  ct uuid; cv uuid; m bigint; n int;
begin
  insert into public.contacts (organization_id, name, phone) values (a, 'WhatsApp 1111', '5581911111111') returning id into ct;
  insert into public.conversations (organization_id, contact_id, last_inbound_at) values (a, ct, now() - interval '5 minutes') returning id into cv;
  insert into public.messages (organization_id, conversation_id, direction, body, channel, created_at)
    values (a, cv, 'in', 'Oi', 'web', now() - interval '5 minutes') returning id into m;
  if exists (select 1 from public.ai_due(a)) then raise exception 'FALHOU: assistente sem estar ligada'; end if;

  insert into public.ai_settings (organization_id, enabled, enabled_at, open_hour, close_hour, weekend, mode, audience) values (a, true, now(), 0, 24, true, 'automatico', 'primeiro');
  if exists (select 1 from public.ai_due(a)) then raise exception 'FALHOU: respondeu mensagem de antes de ligar'; end if;
  update public.ai_settings set enabled_at = now() - interval '1 hour';
  select count(*) into n from public.ai_due(a);
  if n <> 1 then raise exception 'FALHOU: primeiro contato não apareceu (%)', n; end if;
  update public.ai_settings set wait_minutes = 10;
  if exists (select 1 from public.ai_due(a)) then raise exception 'FALHOU: não esperou a equipe'; end if;
  update public.ai_settings set wait_minutes = 3, monthly_limit = 1;
  insert into public.ai_usage (organization_id, agent, model, input_tokens, output_tokens, cost_usd) values (a, 'primeiro_contato', 'm', 1, 1, 0);
  if exists (select 1 from public.ai_due(a)) then raise exception 'FALHOU: passou do limite do mês'; end if;
  update public.ai_settings set monthly_limit = 100;

  select count(*) into n from public.claim_ai_conversations(a, 3) where conversation_id = cv and message_id = m and replies = 0;
  if n <> 1 or exists (select 1 from public.claim_ai_conversations(a, 3)) then raise exception 'FALHOU: reserva da conversa'; end if;
  -- a pessoa escreveu enquanto a resposta era feita
  insert into public.messages (organization_id, conversation_id, direction, body, channel, created_at) values (a, cv, 'in', 'Sou a Ana', 'web', now() - interval '4 minutes') returning id into m;
  if public.finish_ai_reply(cv, m - 1, 'x', null, null, null) then raise exception 'FALHOU: respondeu sem ler a última'; end if;
  perform public.claim_ai_conversations(a, 3);
  if not public.finish_ai_reply(cv, m, 'Olá, Ana', null, 'Ana quer consulta', 'Ana') then raise exception 'FALHOU: resposta não gravada'; end if;
  if not exists (select 1 from public.messages where conversation_id = cv and ai and status = 'queued' and sender_id is null)
     or not exists (select 1 from public.contacts where id = ct and name = 'Ana') then raise exception 'FALHOU: resposta ou nome'; end if;
  if exists (select 1 from public.ai_due(a)) then raise exception 'FALHOU: respondeu duas vezes'; end if;

  -- segue a conversa e para quando a equipe escreve
  update public.messages set created_at = now() - interval '3 minutes' where conversation_id = cv and ai;
  insert into public.messages (organization_id, conversation_id, direction, body, channel, created_at) values (a, cv, 'in', 'Amanhã', 'web', now() - interval '1 minute') returning id into m;
  select count(*) into n from public.ai_due(a);
  if n <> 1 then raise exception 'FALHOU: não continuou a conversa'; end if;
  perform public.claim_ai_conversations(a, 3);
  insert into public.messages (organization_id, conversation_id, direction, body, channel, created_at) values (a, cv, 'out', 'Oi, aqui é da equipe', 'web', now() - interval '2 minutes');
  if public.finish_ai_reply(cv, m, 'x', null, null, null) or exists (select 1 from public.ai_due(a)) then raise exception 'FALHOU: falou por cima da equipe'; end if;
  delete from public.messages where conversation_id = cv and body = 'Oi, aqui é da equipe';

  -- três falhas: fica para a equipe
  for i in 1..4 loop
    update public.ai_conversations set claimed_at = now() - interval '3 minutes' where conversation_id = cv;
    perform public.claim_ai_conversations(a, 3);
  end loop;
  if not exists (select 1 from public.ai_conversations where conversation_id = cv and state = 'parada' and reason = 'falha') then
    raise exception 'FALHOU: insistiu depois das falhas'; end if;

  -- motivo de parada encerra
  update public.ai_conversations set state = 'ativa', reason = null, claimed_at = null where conversation_id = cv;
  perform public.finish_ai_reply(cv, m, 'A equipe continua', 'concluido', null, 'Outro nome');
  if not exists (select 1 from public.ai_conversations where conversation_id = cv and state = 'parada' and reason = 'concluido' and summary = 'Ana quer consulta')
     or not exists (select 1 from public.contacts where id = ct and name = 'Ana') then raise exception 'FALHOU: parada'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
do $$ begin
  if not exists (select 1 from public.scheduled_messages) or not exists (select 1 from public.ai_conversations) then
    raise exception 'FALHOU: equipe não vê agendadas ou assistente'; end if;
  begin insert into public.scheduled_messages (organization_id, conversation_id, body, send_at) select organization_id, conversation_id, 'x', now() from public.scheduled_messages limit 1;
    raise exception 'FALHOU: usuário agendou direto no banco'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.ai_settings; raise exception 'FALHOU: usuário leu a configuração'; exception when insufficient_privilege then null; end;
  begin perform public.finish_ai_reply(gen_random_uuid(), 1, 'x', null, null, null); raise exception 'FALHOU: usuário escreveu como assistente'; exception when insufficient_privilege then null; end;
  begin perform public.import_whatsapp_chats('aaaaaaaa-0000-0000-0000-000000000001', '[]'); raise exception 'FALHOU: usuário importou'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b9","role":"authenticated"}', true);
do $$ begin
  if exists (select 1 from public.scheduled_messages) or exists (select 1 from public.ai_conversations) then
    raise exception 'FALHOU: outra clínica viu agendadas ou assistente'; end if;
end $$;
reset role;
rollback;
\echo 'conversas_agendamento_assistente.sql: ok'
