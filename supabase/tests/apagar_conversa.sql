-- Teste de apagar conversa no Atendimento. Rode depois da migração 0019. Termina em ROLLBACK. Falha = "FALHOU: ...".
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'dono@a.com');
insert into public.organizations (id, name, plan) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Clinica A', 'premium'), ('bbbbbbbb-0000-0000-0000-000000000001', 'Clinica B', 'premium');
insert into public.memberships (organization_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner');
insert into public.whatsapp_web_connections (organization_id, mode, paired_at, phone, state) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'servidor', now(), '5581999990000', 'conectado');
insert into public.contacts (id, organization_id, name, phone) values
  ('cccccccc-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Apagada', '5581988887777'),
  ('cccccccc-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001', 'Fica', '5581988886666');

create function pg_temp.msg(id text, o boolean, at timestamptz, body text) returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'out', o, 'at', at, 'kind', 'text', 'body', body, 'status', case when o then 'read' else 'received' end) $$;
create function pg_temp.chat(m jsonb) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('phone', '5581988887777', 'phones', jsonb_build_array('5581988887777', '558188887777'),
    'name', 'Apagada', 'provisional', false, 'unread', 1, 'messages', m)) $$;

do $$
declare
  a uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; b uuid := 'bbbbbbbb-0000-0000-0000-000000000001';
  dono uuid := '00000000-0000-0000-0000-0000000000a1';
  p uuid := 'cccccccc-0000-0000-0000-0000000000a1'; f uuid := 'cccccccc-0000-0000-0000-0000000000a2';
  v_conv uuid; v_fica uuid; v_nova uuid; v_camp uuid; v_fila bigint; r text; n int;
  velhas jsonb := jsonb_build_array(pg_temp.msg('w1', false, now() - interval '2 hours', 'oi'), pg_temp.msg('w2', true, now() - interval '1 hour', 'olá'));
begin
  perform public.import_whatsapp_chats(a, pg_temp.chat(velhas));
  select id into v_conv from public.conversations where contact_id = p;
  if public.from_phone_book(p) then raise exception 'FALHOU: conhecida antes da hora'; end if;
  perform public.record_inbound_message(a, v_conv, 'text', 'sair', 'w3', 'web', now(), true);
  insert into public.conversations (organization_id, contact_id) values (a, f) returning id into v_fica;
  insert into public.messages (organization_id, conversation_id, direction, body, status, wa_message_id) values (a, v_fica, 'in', 'oi', 'received', 'f1');
  insert into public.scheduled_messages (organization_id, conversation_id, body, send_at) values (a, v_conv, 'volte', now() + interval '1 day');
  insert into public.ai_conversations (conversation_id, organization_id, state, reason) values (v_conv, a, 'parada', 'equipe');
  insert into public.ai_questions (organization_id, conversation_id, question) values (a, v_conv, 'pergunta da pessoa');
  insert into public.campaigns (organization_id, name, channel, body_preview, status) values (a, 'Camp', 'web', 'Oi', 'enviando') returning id into v_camp;
  insert into public.messages (organization_id, conversation_id, direction, body, status, channel, claimed_at)
    values (a, v_conv, 'out', 'campanha', 'queued', 'web', now()) returning id into v_fila;
  insert into public.campaign_recipients (organization_id, campaign_id, contact_id, message_id) values (a, v_camp, p, v_fila);

  -- Outra clínica não apaga; mensagem saindo agora espera.
  if public.delete_conversation(b, v_conv, dono) <> 'nao_encontrada' then raise exception 'FALHOU: outra clínica apagou'; end if;
  if public.delete_conversation(a, v_conv, dono) <> 'enviando' then raise exception 'FALHOU: apagou com mensagem saindo'; end if;
  if (select count(*) from public.messages where conversation_id = v_conv) <> 4 then raise exception 'FALHOU: apagou pela metade'; end if;

  update public.messages set claimed_at = null where id = v_fila;
  r := public.delete_conversation(a, v_conv, dono);
  if r <> 'ok' then raise exception 'FALHOU: não apagou: %', r; end if;
  if exists (select 1 from public.conversations where id = v_conv) or exists (select 1 from public.messages where conversation_id = v_conv)
     or exists (select 1 from public.scheduled_messages) or exists (select 1 from public.ai_questions) then raise exception 'FALHOU: sobrou algo'; end if;
  if not exists (select 1 from public.contacts where id = p and opt_out) then raise exception 'FALHOU: perdeu o contato ou o SAIR'; end if;
  if (select count(*) from public.messages where conversation_id = v_fica) <> 1 then raise exception 'FALHOU: mexeu em outra conversa'; end if;
  if not exists (select 1 from public.campaign_recipients where contact_id = p and status = 'ignorada') then raise exception 'FALHOU: campanha mandaria de novo'; end if;
  if not exists (select 1 from public.audit_logs where action = 'conversation.deleted' and actor_id = dono and entity_id = v_conv::text
                  and (meta ->> 'messages')::int = 4) then raise exception 'FALHOU: sem registro'; end if;
  if not public.from_phone_book(p) then raise exception 'FALHOU: viraria primeiro contato'; end if;
  if public.delete_conversation(a, v_conv, dono) <> 'nao_encontrada' then raise exception 'FALHOU: apagou duas vezes'; end if;

  -- O celular manda as conversas de novo: a apagada não volta, nem vazia.
  perform public.import_whatsapp_chats(a, pg_temp.chat(velhas || pg_temp.msg('w3', false, now(), 'sair')));
  if exists (select 1 from public.conversations where contact_id = p) then raise exception 'FALHOU: voltou do celular'; end if;
  if not public.message_removed(a, 'w1') or public.message_removed(b, 'w1') or public.message_removed(a, 'f1') then raise exception 'FALHOU: marca de apagada'; end if;

  -- A pessoa escreve de novo: conversa nova, só com a mensagem nova e a assistente ainda parada.
  perform public.import_whatsapp_chats(a, pg_temp.chat(velhas || pg_temp.msg('w4', false, now(), 'voltei')));
  select id into v_nova from public.conversations where contact_id = p;
  select count(*) into n from public.messages where conversation_id = v_nova;
  if n <> 1 or not exists (select 1 from public.conversations where id = v_nova and last_preview = 'voltei') then raise exception 'FALHOU: conversa nova com % mensagens', n; end if;
  if not exists (select 1 from public.ai_conversations where conversation_id = v_nova and state = 'parada' and reason = 'equipe')
     or exists (select 1 from public.contacts where id = p and assistant_stopped) then raise exception 'FALHOU: assistente voltou sozinha'; end if;
end $$;

/* Pela API, com a sessão da pessoa: só pelo servidor */
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","aal":"aal1"}', true);
do $$
declare v text;
begin
  foreach v in array array['delete from public.conversations', 'select * from public.removed_messages',
    'select public.message_removed(''aaaaaaaa-0000-0000-0000-000000000001'', ''w1'')',
    'select public.delete_conversation(''aaaaaaaa-0000-0000-0000-000000000001'', gen_random_uuid(), null)'] loop
    begin
      execute v;
      raise exception 'FALHOU: usuário conseguiu: %', v;
    exception when insufficient_privilege then null; end;
  end loop;
end $$;
rollback;
\echo apagar_conversa ok
