-- Teste do WhatsApp Web (extensão): segredo protegido, isolamento e fila de envio.
-- Rode depois das migrações 0001 a 0007. Termina em ROLLBACK. Falha = "FALHOU: ...".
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
insert into public.whatsapp_web_connections (organization_id, token_hash, paired_at, phone, state) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'hash-a', now(), '5511999990000', 'conectado'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'hash-b', now(), '5511999991111', 'conectado');
insert into public.contacts (id, organization_id, name, phone) values
  ('cccccccc-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Paciente A', '5511988887777'),
  ('cccccccc-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000001', 'Paciente B', '5511988886666');
insert into public.conversations (id, organization_id, contact_id) values
  ('eeeeeeee-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-0000000000a1'),
  ('eeeeeeee-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-0000000000b1');
insert into public.messages (organization_id, conversation_id, direction, body, status, channel, created_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-0000000000a1', 'out', 'nova', 'queued', 'web', now()),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-0000000000a1', 'out', 'velha', 'queued', 'web', now() - interval '13 hours'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-0000000000a1', 'out', 'da meta', 'queued', 'cloud', now()),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-0000000000b1', 'out', 'de B', 'queued', 'web', now());
insert into public.campaigns (id, organization_id, name, channel, body_preview, status, created_by) values
  ('99999999-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Campanha A', 'web', 'Olá', 'enviando', '00000000-0000-0000-0000-0000000000a1');
insert into public.campaign_recipients (organization_id, campaign_id, contact_id, message_id)
  select 'aaaaaaaa-0000-0000-0000-000000000001', '99999999-0000-0000-0000-0000000000a1', 'cccccccc-0000-0000-0000-0000000000a1', id
    from public.messages where body = 'nova';

do $$
declare n int; b text; st text;
begin
  begin
    update public.whatsapp_web_connections set phone = '5511999990000' where token_hash = 'hash-b';
    raise exception 'FALHOU: mesmo número em duas clínicas';
  exception when unique_violation then null;
  end;
  begin
    insert into public.campaigns (organization_id, name, body_preview) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Sem modelo', 'x');
    raise exception 'FALHOU: campanha da Meta sem modelo';
  exception when check_violation then null;
  end;

  select count(*), max(body) into n, b from public.claim_web_outbox('aaaaaaaa-0000-0000-0000-000000000001', 10);
  if n <> 1 or b <> 'nova' then raise exception 'FALHOU: fila entregou % (%)', n, b; end if;
  select count(*) into n from public.claim_web_outbox('aaaaaaaa-0000-0000-0000-000000000001', 10);
  if n <> 0 then raise exception 'FALHOU: mensagem entregue duas vezes'; end if;
  if (select status from public.messages where body = 'velha') <> 'failed' then raise exception 'FALHOU: mensagem velha não expirou'; end if;
  if (select status from public.messages where body = 'da meta') <> 'queued' then raise exception 'FALHOU: mexeu em mensagem da API oficial'; end if;
  if (select claimed_at from public.messages where body = 'de B') is not null then raise exception 'FALHOU: pegou mensagem de outra clínica'; end if;

  -- sem confirmação em 3 minutos: falha, e o destinatário da campanha acompanha
  update public.messages set claimed_at = now() - interval '4 minutes' where body = 'nova';
  perform public.claim_web_outbox('aaaaaaaa-0000-0000-0000-000000000001', 10);
  select status into st from public.campaign_recipients;
  if st <> 'falhou' then raise exception 'FALHOU: destinatário ficou %', st; end if;
  -- confirmação atrasada corrige
  update public.messages set status = 'sent' where body = 'nova';
  select status into st from public.campaign_recipients where error is null;
  if st is distinct from 'enviada' then raise exception 'FALHOU: confirmação atrasada ignorada'; end if;
end $$;

-- Atendente de A: vê se está conectado, só da própria clínica, e nunca o segredo
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.whatsapp_web_connections;
  if n <> 1 then raise exception 'FALHOU: atendente vê % conexões', n; end if;
  begin
    perform token_hash from public.whatsapp_web_connections;
    raise exception 'FALHOU: leu o hash do token';
  exception when insufficient_privilege then null;
  end;
  begin
    perform pair_code_hash from public.whatsapp_web_connections;
    raise exception 'FALHOU: leu o hash do código';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.whatsapp_web_connections set state = 'conectado';
    raise exception 'FALHOU: alterou a conexão';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.claim_web_outbox('aaaaaaaa-0000-0000-0000-000000000001', 1);
    raise exception 'FALHOU: usuário comum leu a fila de envio';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
set local role anon;
do $$ begin
  perform state from public.whatsapp_web_connections;
  raise exception 'FALHOU: anônimo leu a conexão';
exception when insufficient_privilege then null;
end $$;
reset role;
select 'whatsapp_web.sql: todas as verificações passaram' as resultado;
rollback;
