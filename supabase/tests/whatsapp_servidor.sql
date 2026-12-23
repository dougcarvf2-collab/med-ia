-- Teste do WhatsApp pelo servidor: trava por número, sessão protegida e isolamento.
-- Rode depois das migrações 0001 a 0008. Termina em ROLLBACK. Falha = "FALHOU: ...".
begin;

insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-owner@teste.local');
insert into public.organizations (id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Clinica A'), ('bbbbbbbb-0000-0000-0000-000000000001', 'Clinica B'),
  ('cccccccc-0000-0000-0000-000000000001', 'Clinica C');
insert into public.memberships (organization_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner');
insert into public.whatsapp_web_connections (organization_id, mode, paired_at, qr_until, state) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'servidor', now(), null, 'conectado'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'servidor', null, now() - interval '1 minute', 'aguardando'),
  ('cccccccc-0000-0000-0000-000000000001', 'extensao', now(), null, 'conectado');
insert into public.contacts (id, organization_id, name, phone) values
  ('cccccccc-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Paciente A', '5511988887777');
insert into public.conversations (id, organization_id, contact_id) values
  ('eeeeeeee-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-0000000000a1');

do $$
declare
  a constant uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  b constant uuid := 'bbbbbbbb-0000-0000-0000-000000000001';
  w1 constant uuid := '11111111-0000-0000-0000-000000000001';
  w2 constant uuid := '22222222-0000-0000-0000-000000000001';
  n int; r record;
begin
  -- só a clínica conectada pelo servidor: não a do QR vencido, nem a da extensão, nem as de demonstração
  select count(*) into n from public.claim_whatsapp_sessions(w1, 50) c where c.organization_id = a;
  if n <> 1 then raise exception 'FALHOU: não assumiu a clínica A'; end if;
  select count(*) into n from public.claim_whatsapp_sessions(w1, 50) c
    where c.organization_id in (b, 'cccccccc-0000-0000-0000-000000000001');
  if n <> 0 then raise exception 'FALHOU: assumiu quem não devia'; end if;
  select count(*) into n from public.claim_whatsapp_sessions(w2, 50) c where c.organization_id = a;
  if n <> 0 then raise exception 'FALHOU: dois processos no mesmo número'; end if;

  -- trabalho a fazer
  select * into r from public.claim_whatsapp_sessions(w1, 50) c where c.organization_id = a;
  if r.has_work or r.stop or not r.paired then raise exception 'FALHOU: situação errada %', r; end if;
  insert into public.messages (organization_id, conversation_id, direction, body, status, channel)
    values (a, 'eeeeeeee-0000-0000-0000-0000000000a1', 'out', 'oi', 'queued', 'web');
  select * into r from public.claim_whatsapp_sessions(w1, 50) c where c.organization_id = a;
  if not r.has_work then raise exception 'FALHOU: não viu a mensagem na fila'; end if;

  -- sessão: só quem tem a trava lê e grava
  perform public.save_whatsapp_session(a, w1, '[{"k":"creds","i":"x","d":"um"},{"k":"creds","i":"y","d":"dois"}]');
  perform public.save_whatsapp_session(a, w1, '[{"k":"creds","i":"x","d":"novo"},{"k":"creds","i":"y","d":null}]');
  select count(*) into n from public.load_whatsapp_session(a, w1, 'creds', '{x,y}') l where l.data = 'novo';
  if n <> 1 or (select count(*) from public.whatsapp_session_data where organization_id = a) <> 1 then
    raise exception 'FALHOU: gravação da sessão'; end if;
  begin
    perform public.save_whatsapp_session(a, w2, '[{"k":"creds","i":"x","d":"invasor"}]');
    raise exception 'FALHOU: gravou sem a trava';
  exception when raise_exception then if sqlerrm <> 'lease_lost' then raise; end if;
  end;
  begin
    perform public.load_whatsapp_session(a, w2, 'creds', '{x}');
    raise exception 'FALHOU: leu sem a trava';
  exception when raise_exception then if sqlerrm <> 'lease_lost' then raise; end if;
  end;

  -- trava vencida: outro assume e o antigo não grava mais
  update public.whatsapp_web_connections set lease_until = now() - interval '1 second' where organization_id = a;
  select count(*) into n from public.claim_whatsapp_sessions(w2, 50) c where c.organization_id = a;
  if n <> 1 then raise exception 'FALHOU: não assumiu trava vencida'; end if;
  begin
    perform public.save_whatsapp_session(a, w1, '[{"k":"creds","i":"x","d":"antigo"}]');
    raise exception 'FALHOU: processo antigo gravou';
  exception when raise_exception then if sqlerrm <> 'lease_lost' then raise; end if;
  end;
  perform public.release_whatsapp_sessions(w2);
  perform public.claim_whatsapp_sessions(w1, 50);

  -- WhatsApp encerrou: apaga a sessão, guarda o motivo e ninguém tenta de novo
  perform public.end_whatsapp_session(a, w1, 'encerrado');
  if exists (select 1 from public.whatsapp_session_data where organization_id = a) then raise exception 'FALHOU: sessão ficou'; end if;
  select count(*) into n from public.claim_whatsapp_sessions(w1, 50) c where c.organization_id = a;
  if n <> 0 then raise exception 'FALHOU: insistiu em sessão encerrada'; end if;

  -- pedido de desconectar: vale até para sessão encerrada, e apaga tudo
  update public.whatsapp_web_connections set stop_requested_at = now() where organization_id = a;
  select * into r from public.claim_whatsapp_sessions(w1, 50) c where c.organization_id = a;
  if not r.stop then raise exception 'FALHOU: não viu o pedido de desconectar'; end if;
  perform public.save_whatsapp_session(a, w1, '[{"k":"creds","i":"x","d":"z"}]');
  perform public.end_whatsapp_session(a, w1, null);
  if exists (select 1 from public.whatsapp_web_connections where organization_id = a)
     or exists (select 1 from public.whatsapp_session_data where organization_id = a) then
    raise exception 'FALHOU: conexão ou sessão ficou'; end if;
  insert into public.whatsapp_web_connections (organization_id, mode, paired_at, qr, state)
    values (a, 'servidor', now(), 'segredo-do-qr', 'conectado');
end $$;

-- Dono da clínica: nem ele lê a sessão, o QR code ou a trava direto do banco
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
do $$
declare q text;
begin
  foreach q in array array[
    'select data from public.whatsapp_session_data',
    'select qr from public.whatsapp_web_connections',
    'select lease_worker from public.whatsapp_web_connections',
    'update public.whatsapp_web_connections set stop_requested_at = now()',
    'select * from public.claim_whatsapp_sessions(gen_random_uuid(), 1)',
    'select * from public.load_whatsapp_session(gen_random_uuid(), gen_random_uuid(), ''creds'', ''{x}'')',
    'select public.save_whatsapp_session(gen_random_uuid(), gen_random_uuid(), ''[]'')',
    'select public.set_whatsapp_qr(gen_random_uuid(), gen_random_uuid(), ''x'')',
    'select public.end_whatsapp_session(gen_random_uuid(), gen_random_uuid(), null)',
    'select public.release_whatsapp_sessions(gen_random_uuid())',
    'select public.assert_whatsapp_lease(gen_random_uuid(), gen_random_uuid())'
  ] loop
    begin
      execute q;
      raise exception 'FALHOU: permitido: %', q;
    exception when insufficient_privilege then null;
    end;
  end loop;
end $$;

rollback;
\echo 'whatsapp_servidor.sql: passou'
