-- Teste da agenda do celular, das etiquetas ligadas ao contato e do admin master nas clínicas.
-- Rode depois das migrações 0001 a 0016. Termina em ROLLBACK. Falha = "FALHOU: ...".
begin;
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@teste.local'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'super@teste.local');
update public.profiles set is_super_admin = true where id = '00000000-0000-0000-0000-0000000000c1';
insert into public.organizations (id, name, status) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Clinica A', 'active'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'Clinica B', 'active'),
  ('cccccccc-0000-0000-0000-000000000001', 'Clinica C', 'suspended');
insert into public.memberships (organization_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'attendant');
insert into public.whatsapp_web_connections (organization_id, mode, paired_at, phone, state) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'servidor', now(), '5581999990000', 'conectado'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'servidor', now(), '5581999990001', 'conectado');
insert into public.contacts (organization_id, name, phone) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'WhatsApp 7777', '5581988887777'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Nome da equipe', '5581988886666'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'Da B', '5581988887777'),
  ('cccccccc-0000-0000-0000-000000000001', 'Da C', '5581988887777');

do $$
declare a uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; n int; t text;
begin
  begin
    update public.whatsapp_web_connections set phone = '5581999990000' where organization_id = 'bbbbbbbb-0000-0000-0000-000000000001';
    raise exception 'FALHOU: mesmo número em duas clínicas';
  exception when unique_violation then null; end;
  begin
    insert into public.whatsapp_web_connections (organization_id) values (a);
    raise exception 'FALHOU: dois WhatsApp na mesma clínica';
  exception when unique_violation then null; end;

  perform public.replace_whatsapp_labels(a, '[{"id":"1","name":"Retorno","people":[{"phone":"558188887777","name":"Maria"},{"phone":"5581977776666","name":null}]}]');
  select count(*) into n from public.contact_whatsapp_labels where organization_id = a;
  if n <> 2 then raise exception 'FALHOU: etiqueta ligada a % contatos (esperado 2)', n; end if;
  if not exists (select 1 from public.contacts where organization_id = a and phone = '5581977776666' and source = 'agenda') then
    raise exception 'FALHOU: etiquetado sem cadastro não virou contato'; end if;
  select name into t from public.contacts where organization_id = a and phone = '5581988887777';
  if t <> 'Maria' then raise exception 'FALHOU: nome provisório ficou %', t; end if;

  -- Contato apagado pela equipe não volta quando outra etiqueta muda.
  delete from public.contacts where organization_id = a and phone = '5581977776666';
  perform public.replace_whatsapp_labels(a, '[{"id":"1","name":"Retorno","people":[{"phone":"558188887777","name":"Maria"},{"phone":"5581977776666","name":null}]},{"id":"2","name":"Outra","people":[]}]');
  if exists (select 1 from public.contacts where organization_id = a and phone = '5581977776666') then
    raise exception 'FALHOU: contato apagado voltou'; end if;
  -- Daqui em diante ele vale como pessoa nunca cadastrada (o excluído é testado em correcoes.sql).
  delete from public.removed_contacts where organization_id = a;
  -- A 0017 tira o excluído das etiquetas; aqui ele volta a estar nelas, como na próxima leitura do celular.
  insert into public.whatsapp_label_people (label_id, phone) select id, '5581977776666' from public.whatsapp_labels where organization_id = a and wa_id = '1';

  perform public.import_whatsapp_contacts(a, '[{"phone":"558188886666","name":"Outro nome"},{"phone":"5581977776666","name":"Bia"},{"phone":"558177776666","name":"Bia 2"},{"phone":"5581999990000","name":"Eu"},{"phone":"14155550100","name":"John"}]');
  select count(*) into n from public.contacts where organization_id = a;
  if n <> 4 then raise exception 'FALHOU: agenda deixou % contatos (esperado 4)', n; end if;
  if not exists (select 1 from public.contacts where organization_id = a and name = 'Nome da equipe') then
    raise exception 'FALHOU: agenda trocou o nome dado pela equipe'; end if;
  select count(*) into n from public.contact_whatsapp_labels l join public.contacts c on c.id = l.contact_id where c.phone in ('5581977776666', '558177776666');
  if n <> 1 then raise exception 'FALHOU: contato novo sem a etiqueta que já tinha'; end if;
  update public.contacts set phone = '5581911112222' where organization_id = a and phone = '5581988887777';
  select count(*) into n from public.contact_whatsapp_labels l join public.contacts c on c.id = l.contact_id where c.phone = '5581911112222';
  if n <> 0 then raise exception 'FALHOU: trocou o telefone e ficou com a etiqueta'; end if;

  insert into public.conversations (organization_id, contact_id) select a, id from public.contacts where organization_id = a and phone = '14155550100';
  if (select source from public.contacts where organization_id = a and phone = '14155550100') <> 'whatsapp' then
    raise exception 'FALHOU: conversou e continua só na agenda'; end if;
  if (select count(*) from public.contacts where organization_id = 'bbbbbbbb-0000-0000-0000-000000000001') <> 1 then
    raise exception 'FALHOU: mexeu em outra clínica'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $$
begin
  if exists (select 1 from public.contacts where organization_id <> 'aaaaaaaa-0000-0000-0000-000000000001') then
    raise exception 'FALHOU: atendente de A leu outra clínica'; end if;
  if not exists (select 1 from public.contact_whatsapp_labels) then raise exception 'FALHOU: atendente não vê as etiquetas'; end if;
  if public.has_org_role('aaaaaaaa-0000-0000-0000-000000000001', array['owner', 'admin']::public.app_role[]) then
    raise exception 'FALHOU: atendente virou administrador'; end if;
  begin perform public.import_whatsapp_contacts('aaaaaaaa-0000-0000-0000-000000000001', '[]'); raise exception 'FALHOU: usuário importou agenda';
  exception when insufficient_privilege then null; end;
  begin insert into public.contact_whatsapp_labels select * from public.contact_whatsapp_labels; raise exception 'FALHOU: usuário gravou etiqueta';
  exception when insufficient_privilege then null; end;
  insert into public.contacts (organization_id, name, phone) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Pela tela', '5581912345678');
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
do $$
begin
  if exists (select 1 from public.contacts) then raise exception 'FALHOU: admin master leu contatos sem informar o motivo'; end if;
end $$;
reset role;
insert into public.platform_access (user_id, organization_id, reason)
  select '00000000-0000-0000-0000-0000000000c1', id, 'Suporte de teste' from public.organizations where name like 'Clinica _';
set local role authenticated;
do $$
begin
  if (select count(distinct organization_id) from public.contacts where organization_id in
       ('aaaaaaaa-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001')) <> 2 then
    raise exception 'FALHOU: admin master não abre as clínicas'; end if;
  if exists (select 1 from public.contacts where organization_id = 'cccccccc-0000-0000-0000-000000000001') then
    raise exception 'FALHOU: admin master leu clínica suspensa'; end if;
end $$;
reset role;
select 'OK' as resultado;
rollback;
