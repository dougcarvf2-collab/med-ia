-- Teste das etiquetas do WhatsApp. Rode depois das migrações 0001 a 0009. Termina em ROLLBACK. Falha = "FALHOU: ...".
begin;

insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-owner@teste.local');
insert into public.organizations (id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Clinica A'), ('bbbbbbbb-0000-0000-0000-000000000001', 'Clinica B');
insert into public.memberships (organization_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner');
insert into public.whatsapp_web_connections (organization_id, mode, paired_at, phone, state) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'servidor', now(), '5581900000001', 'conectado'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'servidor', now(), '5581900000002', 'conectado');

do $$
declare
  a constant uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  b constant uuid := 'bbbbbbbb-0000-0000-0000-000000000001';
  first uuid; n int;
begin
  perform public.replace_whatsapp_labels(b, '[{"id":"1","name":"Da B","people":[{"phone":"5581911110000","name":null}]}]');
  perform public.replace_whatsapp_labels(a, '[{"id":"1","name":"Retorno","unresolved":2,"people":[{"phone":"5581988887777","name":"Maria"},{"phone":"5581988887777","name":"Repetida"}]},{"id":"2","name":"Exame","people":[]}]');
  select id into first from public.whatsapp_labels where organization_id = a and wa_id = '1' and unresolved = 2;
  select count(*) into n from public.whatsapp_label_people where label_id = first;
  if first is null or n <> 1 then raise exception 'FALHOU: gravação das etiquetas'; end if;

  -- renomear e trocar pessoas mantém a etiqueta; a que sumiu do celular sai
  perform public.replace_whatsapp_labels(a, '[{"id":"1","name":"Retornos","people":[{"phone":"5581977776666","name":null}]}]');
  select count(*) into n from public.whatsapp_labels l join public.whatsapp_label_people p on p.label_id = l.id
    where l.organization_id = a and l.id = first and l.name = 'Retornos' and p.phone = '5581977776666';
  if n <> 1 or (select count(*) from public.whatsapp_labels where organization_id = a) <> 1 then
    raise exception 'FALHOU: troca das etiquetas'; end if;
  if not exists (select 1 from public.whatsapp_labels where organization_id = b and name = 'Da B') then
    raise exception 'FALHOU: mexeu em outra clínica'; end if;

  -- atualização comum não apaga; desconectar apaga e nada novo entra
  update public.whatsapp_web_connections set state = 'desconectado', last_seen_at = now() where organization_id = a;
  if not exists (select 1 from public.whatsapp_labels where organization_id = a) then
    raise exception 'FALHOU: queda curta apagou as etiquetas'; end if;
  update public.whatsapp_web_connections set phone = null where organization_id = a;
  perform public.replace_whatsapp_labels(a, '[{"id":"1","name":"Atrasada","people":[]}]');
  if exists (select 1 from public.whatsapp_labels where organization_id = a) then
    raise exception 'FALHOU: etiquetas depois de desconectar'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
do $$ begin
  begin perform 1 from public.whatsapp_label_people; raise exception 'FALHOU: usuário leu telefones';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.whatsapp_labels; raise exception 'FALHOU: usuário leu etiquetas';
  exception when insufficient_privilege then null; end;
  begin perform public.replace_whatsapp_labels('aaaaaaaa-0000-0000-0000-000000000001', '[]'); raise exception 'FALHOU: usuário gravou etiquetas';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
\echo 'etiquetas_whatsapp.sql: ok'
