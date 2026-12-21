-- Teste da Etapa 06 (WhatsApp e atendimento): isolamento, token protegido e regras das conversas.
-- Rode depois das migrações 0001 a 0004. Termina em ROLLBACK. Falha = "FALHOU: ...".
begin;

insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-owner@teste.local'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-atend@teste.local'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b-owner@teste.local');
insert into public.organizations (id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Clinica A'), ('bbbbbbbb-0000-0000-0000-000000000001', 'Clinica B');
insert into public.memberships (organization_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'attendant'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.whatsapp_accounts (organization_id, phone_number_id, display_phone, access_token) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '111111', '5511999990000', 'TOKEN-SECRETO-A'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '222222', '5511999991111', 'TOKEN-SECRETO-B');
insert into public.contacts (id, organization_id, name, phone) values
  ('cccccccc-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Paciente A', '5511988887777'),
  ('cccccccc-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000001', 'Paciente B', '5511988886666'),
  ('cccccccc-0000-0000-0000-0000000000a9', 'aaaaaaaa-0000-0000-0000-000000000001', 'Turista', '14155550123');
insert into public.conversations (id, organization_id, contact_id, last_inbound_at) values
  ('eeeeeeee-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-0000000000a1', now()),
  ('eeeeeeee-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-0000000000b1', now());
insert into public.messages (organization_id, conversation_id, direction, body) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-0000000000a1', 'in', 'Oi A'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-0000000000b1', 'in', 'Oi B');

-- Regras no banco (servidor)
do $$
begin
  begin
    insert into public.conversations (organization_id, contact_id) values ('aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-0000000000a1');
    raise exception 'FALHOU: duas conversas abertas para o mesmo contato';
  exception when unique_violation then null;
  end;
  begin
    insert into public.conversations (organization_id, contact_id) values ('aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-0000000000b1');
    raise exception 'FALHOU: conversa de A com contato de B';
  exception when raise_exception then if sqlerrm like 'FALHOU%' then raise; end if;
  end;
  begin
    insert into public.messages (organization_id, conversation_id, direction, body) values ('aaaaaaaa-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-0000000000b1', 'in', 'x');
    raise exception 'FALHOU: mensagem de A em conversa de B';
  exception when raise_exception then if sqlerrm like 'FALHOU%' then raise; end if;
  end;
  begin
    insert into public.whatsapp_accounts (organization_id, phone_number_id, display_phone, access_token)
      values ('aaaaaaaa-0000-0000-0000-000000000001', '333333', '5511999992222', 't');
    raise exception 'FALHOU: segunda conexão para a mesma clínica';
  exception when unique_violation then null;
  end;
end $$;

-- Atendente de A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.conversations;
  if n <> 1 then raise exception 'FALHOU: atendente vê % conversas', n; end if;
  select count(*) into n from public.messages;
  if n <> 1 then raise exception 'FALHOU: atendente vê % mensagens', n; end if;
  select count(*) into n from public.whatsapp_accounts;
  if n <> 0 then raise exception 'FALHOU: atendente vê a conexão do WhatsApp'; end if;

  -- assume e conclui: gera eventos de sistema
  update public.conversations set assignee_id = auth.uid() where id = 'eeeeeeee-0000-0000-0000-0000000000a1';
  update public.conversations set status = 'closed' where id = 'eeeeeeee-0000-0000-0000-0000000000a1';
  select count(*) into n from public.messages where direction = 'system';
  if n <> 2 then raise exception 'FALHOU: % eventos de sistema (esperado 2)', n; end if;

  begin
    update public.conversations set assignee_id = '00000000-0000-0000-0000-0000000000b1' where id = 'eeeeeeee-0000-0000-0000-0000000000a1';
    raise exception 'FALHOU: transferiu para alguém de fora da clínica';
  exception when raise_exception then if sqlerrm like 'FALHOU%' then raise; end if;
  end;
  update public.conversations set status = 'closed' where id = 'eeeeeeee-0000-0000-0000-0000000000b1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: alterou conversa de B'; end if;
  begin
    insert into public.messages (organization_id, conversation_id, direction, body) values ('aaaaaaaa-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-0000000000a1', 'out', 'forjada');
    raise exception 'FALHOU: cliente gravou mensagem direto';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.conversations set contact_id = 'cccccccc-0000-0000-0000-0000000000a9' where id = 'eeeeeeee-0000-0000-0000-0000000000a1';
    raise exception 'FALHOU: trocou o contato da conversa';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Dono de A vê a conexão, mas nunca o token
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.whatsapp_accounts;
  if n <> 1 then raise exception 'FALHOU: dono vê % conexões', n; end if;
  begin
    perform access_token from public.whatsapp_accounts;
    raise exception 'FALHOU: dono leu o token';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.whatsapp_accounts set phone_number_id = '999999';
    raise exception 'FALHOU: cliente alterou a conexão';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
set local role anon;
do $$ begin
  perform 1 from public.messages;
  raise exception 'FALHOU: anônimo leu mensagens';
exception when insufficient_privilege then null;
end $$;
reset role;
select 'WhatsApp: todas as verificações passaram' as resultado;
rollback;
