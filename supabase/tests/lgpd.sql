-- Teste da exclusão com espera, do prazo de guarda e da segunda etapa no login. Rode depois da migração 0017.
-- Termina em ROLLBACK. Falha = "FALHOU: ...".
begin;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'dono@a.com'), ('00000000-0000-0000-0000-0000000000a2', 'atende@a.com');
insert into public.organizations (id, name, plan) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Clinica A', 'premium'), ('bbbbbbbb-0000-0000-0000-000000000001', 'Clinica B', 'premium');
insert into public.memberships (organization_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'attendant');
insert into public.whatsapp_web_connections (organization_id, mode, paired_at, phone, state) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'servidor', now(), '5581999990000', 'conectado');
insert into public.contacts (id, organization_id, name, phone) values
  ('cccccccc-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Pede exclusao', '5581988887777'),
  ('cccccccc-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001', 'Fica', '5581988886666'),
  ('cccccccc-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000001', 'De B', '5581988887777');

do $$
declare
  a uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; b uuid := 'bbbbbbbb-0000-0000-0000-000000000001';
  p uuid := 'cccccccc-0000-0000-0000-0000000000a1'; f uuid := 'cccccccc-0000-0000-0000-0000000000a2'; pb uuid := 'cccccccc-0000-0000-0000-0000000000b1';
  etiquetas jsonb := '[{"id":"1","name":"Retorno","people":[{"phone":"558188887777","name":"Pede exclusao"},{"phone":"5581988886666","name":"Fica"}]}]';
  v_conv uuid; v_fica uuid; v_velha uuid; v_b uuid; t timestamptz; r jsonb; n int;
begin
  perform public.replace_whatsapp_labels(a, etiquetas);
  insert into public.conversations (organization_id, contact_id) values (a, p) returning id into v_conv;
  insert into public.messages (organization_id, conversation_id, direction, body, status) values (a, v_conv, 'in', 'oi', 'received');
  insert into public.scheduled_messages (organization_id, conversation_id, body, send_at) values (a, v_conv, 'volte', now() + interval '1 day');
  insert into public.ai_questions (organization_id, conversation_id, question) values (a, v_conv, 'pergunta da pessoa');

  /* Exclusão */
  if public.request_contact_deletion(b, p) is not null then raise exception 'FALHOU: outra clínica pediu a exclusão'; end if;
  t := public.request_contact_deletion(a, p);
  if t not between now() + interval '6 days 23 hours' and now() + interval '7 days 1 hour' then raise exception 'FALHOU: espera %', t; end if;
  if not exists (select 1 from public.contacts where id = p and opt_out) then raise exception 'FALHOU: segue recebendo na espera'; end if;
  update public.contacts set opt_out = false where id = p;
  if not exists (select 1 from public.contacts where id = p and opt_out) then raise exception 'FALHOU: liberou envio na espera'; end if;
  if exists (select 1 from public.scheduled_messages where conversation_id = v_conv and status = 'agendada') then
    raise exception 'FALHOU: agendada continua'; end if;
  r := public.purge_expired_data();
  if (r ->> 'contacts')::int <> 0 or not exists (select 1 from public.contacts where id = p) then raise exception 'FALHOU: apagou antes da hora'; end if;

  -- Cancelou: fica, ainda sem receber, e dá para liberar.
  update public.contacts set delete_after = null where id = p;
  update public.contacts set opt_out = false where id = p;
  if exists (select 1 from public.contacts where id = p and (opt_out or delete_after is not null)) then raise exception 'FALHOU: cancelar'; end if;

  update public.contacts set delete_after = now() - interval '1 minute' where id = p;
  if public.request_contact_deletion(a, p) > now() then raise exception 'FALHOU: pedir de novo aumentou a espera'; end if;
  r := public.purge_expired_data();
  if (r ->> 'contacts')::int <> 1 or exists (select 1 from public.contacts where id = p) then raise exception 'FALHOU: não apagou: %', r; end if;
  if exists (select 1 from public.messages where conversation_id = v_conv) or exists (select 1 from public.ai_questions where organization_id = a) then
    raise exception 'FALHOU: sobrou mensagem ou pergunta'; end if;
  if exists (select 1 from public.whatsapp_label_people where phone = '558188887777') then raise exception 'FALHOU: sobrou na etiqueta'; end if;
  perform public.replace_whatsapp_labels(a, etiquetas);
  if exists (select 1 from public.whatsapp_label_people where phone = '558188887777')
     or exists (select 1 from public.contacts where organization_id = a and phone like '%88887777') then raise exception 'FALHOU: voltou pela etiqueta'; end if;
  if not exists (select 1 from public.whatsapp_label_people where phone = '5581988886666') then raise exception 'FALHOU: etiqueta perdeu quem fica'; end if;
  if not exists (select 1 from public.audit_logs where organization_id = a and action = 'contact.deleted' and entity_id = p::text) then
    raise exception 'FALHOU: exclusão sem registro'; end if;
  if (select count(*) from public.contacts where id in (f, pb)) <> 2 then raise exception 'FALHOU: apagou quem não pediu'; end if;

  /* Prazo de guarda */
  insert into public.conversations (organization_id, contact_id, last_message_at) values (a, f, now()) returning id into v_fica;
  insert into public.conversations (organization_id, contact_id, status, last_message_at) values (a, f, 'closed', now() - interval '13 months') returning id into v_velha;
  insert into public.conversations (organization_id, contact_id, last_message_at) values (b, pb, now() - interval '13 months') returning id into v_b;
  insert into public.messages (organization_id, conversation_id, direction, body, status, created_at) values
    (a, v_fica, 'in', 'nova', 'received', now()), (a, v_fica, 'in', 'velha', 'received', now() - interval '13 months'),
    (a, v_velha, 'in', 'velha', 'received', now() - interval '13 months'), (b, v_b, 'in', 'velha', 'received', now() - interval '13 months');
  perform public.purge_expired_data();
  if (select count(*) from public.messages where organization_id = a) <> 3 then raise exception 'FALHOU: sem prazo e apagou'; end if;
  update public.organizations set message_retention_months = 12, message_retention_set_at = now() where id = a;
  perform public.purge_expired_data();
  if (select count(*) from public.messages where organization_id = a) <> 3 then raise exception 'FALHOU: prazo sem os 7 dias'; end if;
  update public.organizations set message_retention_set_at = now() - interval '8 days' where id = a;
  r := public.purge_expired_data();
  if (r ->> 'messages')::int <> 2 or (r ->> 'conversations')::int <> 1 then raise exception 'FALHOU: limpeza por prazo: %', r; end if;
  if not exists (select 1 from public.conversations where id = v_fica) or not exists (select 1 from public.contacts where id = f) then
    raise exception 'FALHOU: prazo apagou conversa atual ou contato'; end if;
  if (select count(*) from public.messages where organization_id = b) <> 1 then raise exception 'FALHOU: prazo de A apagou mensagem de B'; end if;
  insert into public.messages (organization_id, conversation_id, direction, body, status, created_at) values
    (a, v_fica, 'in', 'velha', 'received', now() - interval '13 months'), (a, v_fica, 'in', 'media', 'received', now() - interval '7 months'),
    (b, v_b, 'in', 'velha', 'received', now() - interval '13 months');
  select count(*) into n from public.messages where conversation_id = v_fica;
  if n <> 2 then raise exception 'FALHOU: reimportação deixou % mensagens (esperado 2)', n; end if;
  if (select count(*) from public.messages where organization_id = b) <> 2 then raise exception 'FALHOU: prazo de A barrou B'; end if;
  begin
    update public.organizations set message_retention_months = 1 where id = a;
    raise exception 'FALHOU: aceitou prazo de 1 mês';
  exception when check_violation then null; end;
end $$;

/* Pela API, com a sessão da pessoa */
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","aal":"aal1"}', true);
do $$
declare v text;
begin
  if (select count(*) from public.contacts) <> 1 then raise exception 'FALHOU: sem segunda etapa cadastrada deveria ver'; end if;
  foreach v in array array['delete from public.contacts', 'update public.contacts set delete_after = null',
    'update public.organizations set message_retention_months = null', 'select public.purge_expired_data()',
    'select public.request_contact_deletion(''aaaaaaaa-0000-0000-0000-000000000001'', ''cccccccc-0000-0000-0000-0000000000a2'')'] loop
    begin
      execute v;
      raise exception 'FALHOU: usuário conseguiu: %', v;
    exception when insufficient_privilege then null; end;
  end loop;
end $$;

reset role;
insert into auth.mfa_factors (id, user_id, status, factor_type, created_at, updated_at) values
  (gen_random_uuid(), '00000000-0000-0000-0000-0000000000a1', 'verified', 'totp', now(), now()),
  (gen_random_uuid(), '00000000-0000-0000-0000-0000000000a2', 'unverified', 'totp', now(), now());
set local role authenticated;
do $$
begin
  if exists (select 1 from public.contacts) or exists (select 1 from public.messages) or exists (select 1 from public.organizations)
     or exists (select 1 from public.audit_logs) then raise exception 'FALHOU: só a senha abriu dados de quem tem segunda etapa'; end if;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","aal":"aal2"}', true);
  if (select count(*) from public.contacts) <> 1 or (select count(*) from public.organizations) <> 1 then
    raise exception 'FALHOU: código certo e não abriu'; end if;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","aal":"aal1"}', true);
  if (select count(*) from public.contacts) <> 1 then raise exception 'FALHOU: cadastro pela metade travou a pessoa'; end if;
end $$;
rollback;
\echo lgpd ok
