-- Teste do contato excluído e da mensagem recebida. Rode depois da migração 0016. Termina em ROLLBACK. Falha = "FALHOU: ...".
begin;
insert into public.organizations (id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Clinica A'), ('bbbbbbbb-0000-0000-0000-000000000001', 'Clinica B');
insert into public.whatsapp_web_connections (organization_id, mode, paired_at, phone, state) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'servidor', now(), '5581999990000', 'conectado'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'servidor', now(), '5581999990001', 'conectado');
insert into public.contacts (organization_id, name, phone, opt_out) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Pediu para sair', '5581988887777', true),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Aceita', '5581988886666', false),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Escreve', '5581988885555', false);

do $$
declare
  a uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; b uuid := 'bbbbbbbb-0000-0000-0000-000000000001';
  agenda jsonb := '[{"phone":"558188887777","name":"Pediu para sair"},{"phone":"5581988886666","name":"Aceita"},{"phone":"5581988884444","name":"Nova"}]';
  conversa jsonb; v_contact uuid; v_conv uuid; c record;
begin
  delete from public.contacts where organization_id = a and name in ('Pediu para sair', 'Aceita');
  if exists (select 1 from public.removed_contacts where phone_hash like '%8888%7777%') then
    raise exception 'FALHOU: número guardado sem proteção'; end if;

  perform public.import_whatsapp_contacts(a, agenda);
  if exists (select 1 from public.contacts where organization_id = a and name in ('Pediu para sair', 'Aceita')) then
    raise exception 'FALHOU: excluído voltou pela agenda'; end if;
  if not exists (select 1 from public.contacts where organization_id = a and name = 'Nova') then
    raise exception 'FALHOU: agenda parou de cadastrar'; end if;
  perform public.import_whatsapp_contacts(b, agenda);
  if (select count(*) from public.contacts where organization_id = b) <> 3 then
    raise exception 'FALHOU: exclusão de uma clínica afetou outra'; end if;

  conversa := jsonb_build_array(jsonb_build_object('phone', '5581988886666', 'phones', '["5581988886666","558188886666"]'::jsonb,
    'name', 'Aceita', 'provisional', false, 'unread', 1, 'messages', jsonb_build_array(jsonb_build_object(
      'id', 'antiga', 'out', false, 'at', now() - interval '1 day', 'kind', 'text', 'body', 'oi', 'status', 'received'))));
  perform public.import_whatsapp_chats(a, conversa);
  if exists (select 1 from public.contacts where organization_id = a and phone = '5581988886666') then
    raise exception 'FALHOU: excluído voltou por conversa antiga'; end if;
  perform public.import_whatsapp_chats(a, jsonb_set(jsonb_set(conversa, '{0,messages,0,at}', to_jsonb(now() + interval '1 minute')), '{0,messages,0,id}', '"nova"'));
  if not exists (select 1 from public.contacts where organization_id = a and phone = '5581988886666' and not opt_out) then
    raise exception 'FALHOU: conversa nova de excluído não entrou, ou entrou bloqueada'; end if;

  -- Escreveu de novo, com o outro formato do número: volta, mas segue sem receber.
  insert into public.contacts (organization_id, name, phone) values (a, 'Voltou', '558188887777');
  if not exists (select 1 from public.contacts where name = 'Voltou' and opt_out and opt_out_at is not null) then
    raise exception 'FALHOU: perdeu o pedido de não receber'; end if;
  if exists (select 1 from public.removed_contacts where organization_id = a) then
    raise exception 'FALHOU: marca de excluído não saiu'; end if;

  -- Mensagem recebida
  select id into v_contact from public.contacts where name = 'Escreve';
  insert into public.conversations (organization_id, contact_id) values (a, v_contact) returning id into v_conv;
  if not public.record_inbound_message(a, v_conv, 'text', 'oi', 'm1', 'web', now(), false) then raise exception 'FALHOU: não gravou'; end if;
  if not public.record_inbound_message(a, v_conv, 'text', 'SAIR', 'm2', 'web', now(), true) then raise exception 'FALHOU: não gravou'; end if;
  if public.record_inbound_message(a, v_conv, 'text', 'SAIR', 'm2', 'web', now(), true) then raise exception 'FALHOU: repetida'; end if;
  select ct.opt_out, ct.status, cv.unread_count, cv.last_preview into c
    from public.contacts ct join public.conversations cv on cv.contact_id = ct.id where ct.id = v_contact;
  if not c.opt_out or c.status <> 'em_atendimento' or c.unread_count <> 2 or c.last_preview <> 'SAIR' then
    raise exception 'FALHOU: efeitos da mensagem: %', c; end if;

  -- Falha no meio desfaz a mensagem também.
  update public.contacts set status = 'novo', opt_out = false where id = v_contact;
  alter table public.contacts add constraint teste_falha check (name <> 'Escreve' or not opt_out) not valid;
  begin
    perform public.record_inbound_message(a, v_conv, 'text', 'SAIR', 'm3', 'web', now(), true);
    raise exception 'FALHOU: deveria dar erro';
  exception when check_violation then null; end;
  if exists (select 1 from public.messages where wa_message_id = 'm3') then raise exception 'FALHOU: mensagem ficou sem o pedido de sair'; end if;

  -- Apagar a clínica inteira continua funcionando.
  delete from public.organizations where id = b;
end $$;

set local role authenticated;
do $$
begin
  begin
    perform 1 from public.removed_contacts;
    raise exception 'FALHOU: usuário lê a lista de excluídos';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'OK' as resultado;
rollback;
