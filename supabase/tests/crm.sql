-- Teste do CRM (Etapa 05): isolamento, permissões e histórico automático.
-- Rode depois das migrações 0001 e 0002. Termina em ROLLBACK: não deixa dados.
-- Se algo falhar, o script para com "FALHOU: ...".

begin;

insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-owner@teste.local'),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-atend@teste.local'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b-owner@teste.local');
insert into public.organizations (id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Clinica A'),
  ('bbbbbbbb-0000-0000-0000-000000000001', 'Clinica B');
insert into public.memberships (organization_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'attendant'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.contacts (id, organization_id, name, phone) values
  ('cccccccc-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000001', 'Paciente de B', '5511988887777');
insert into public.tags (id, organization_id, name) values
  ('dddddddd-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000001', 'VIP de B');

-- Atendente da clínica A
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);

do $$
declare n int; cid uuid; tid uuid;
begin
  -- cria contato e etiqueta na própria clínica
  insert into public.contacts (organization_id, name, phone)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'Maria Souza', '5511999990000') returning id into cid;
  insert into public.tags (organization_id, name)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'Retorno') returning id into tid;
  insert into public.contact_tags (contact_id, tag_id, organization_id)
    values (cid, tid, 'aaaaaaaa-0000-0000-0000-000000000001');
  update public.contacts set status = 'agendado', email = 'maria@exemplo.com' where id = cid;
  insert into public.contact_events (organization_id, contact_id, kind, body)
    values ('aaaaaaaa-0000-0000-0000-000000000001', cid, 'note', 'Prefere contato à tarde.');
  delete from public.contact_tags where contact_id = cid and tag_id = tid;

  select count(*) into n from public.contact_events where contact_id = cid;
  if n <> 6 then raise exception 'FALHOU: histórico tem % eventos (esperado 6)', n; end if;
  select count(*) into n from public.contact_events where contact_id = cid and kind = 'status_changed'
    and meta ->> 'from' = 'novo' and meta ->> 'to' = 'agendado';
  if n <> 1 then raise exception 'FALHOU: mudança de situação não registrada'; end if;
  select count(*) into n from public.contact_events where contact_id = cid
    and actor_id = '00000000-0000-0000-0000-0000000000a2';
  if n <> 6 then raise exception 'FALHOU: autoria do histórico errada'; end if;

  -- não enxerga nada da clínica B
  select count(*) into n from public.contacts;
  if n <> 1 then raise exception 'FALHOU: atendente de A enxerga % contatos', n; end if;
  select count(*) into n from public.tags where organization_id = 'bbbbbbbb-0000-0000-0000-000000000001';
  if n <> 0 then raise exception 'FALHOU: atendente de A enxerga etiquetas de B'; end if;

  update public.contacts set name = 'invadido' where id = 'cccccccc-0000-0000-0000-0000000000b1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: A alterou contato de B'; end if;

  -- não cria contato em B
  begin
    insert into public.contacts (organization_id, name, phone)
      values ('bbbbbbbb-0000-0000-0000-000000000001', 'Intruso', '5511900000000');
    raise exception 'FALHOU: A criou contato em B';
  exception when insufficient_privilege then null;
  end;

  -- não liga etiqueta de B a contato de A (nem fingindo ser de A)
  begin
    insert into public.contact_tags (contact_id, tag_id, organization_id)
      values (cid, 'dddddddd-0000-0000-0000-0000000000b1', 'aaaaaaaa-0000-0000-0000-000000000001');
    raise exception 'FALHOU: etiqueta de B ligada a contato de A';
  exception when raise_exception then
    if sqlerrm like 'FALHOU%' then raise; end if;
  end;

  -- não move contato para outra clínica (coluna sem permissão)
  begin
    update public.contacts set organization_id = 'bbbbbbbb-0000-0000-0000-000000000001' where id = cid;
    raise exception 'FALHOU: contato movido de clínica';
  exception when insufficient_privilege then null;
  end;

  -- não forja histórico do sistema
  begin
    insert into public.contact_events (organization_id, contact_id, kind)
      values ('aaaaaaaa-0000-0000-0000-000000000001', cid, 'status_changed');
    raise exception 'FALHOU: atendente forjou evento do sistema';
  exception when insufficient_privilege then null;
  end;
end $$;

-- histórico não pode ser alterado nem apagado
do $$
begin
  begin
    update public.contact_events set body = 'alterado';
    raise exception 'FALHOU: histórico foi alterado';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.contact_events;
    raise exception 'FALHOU: histórico foi apagado';
  exception when insufficient_privilege then null;
  end;
end $$;

-- telefone duplicado na mesma clínica é recusado
do $$
begin
  insert into public.contacts (organization_id, name, phone)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'Duplicado', '5511999990000');
  raise exception 'FALHOU: telefone duplicado aceito';
exception when unique_violation then null;
end $$;

-- atendente não apaga contato
do $$
declare n int;
begin
  delete from public.contacts;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: atendente apagou contato'; end if;
end $$;

-- dono de A apaga; dono de B continua com o seu
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
do $$
declare n int;
begin
  delete from public.contacts;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FALHOU: dono de A apagou % contatos (esperado 1)', n; end if;
end $$;

reset role;
do $$
begin
  if not exists (select 1 from public.contacts where id = 'cccccccc-0000-0000-0000-0000000000b1') then
    raise exception 'FALHOU: contato de B sumiu';
  end if;
end $$;

-- anônimo não lê nada
set local role anon;
do $$
begin
  perform 1 from public.contacts;
  raise exception 'FALHOU: anônimo leu contatos';
exception when insufficient_privilege then null;
end $$;

reset role;
select 'CRM: todas as verificações passaram' as resultado;
rollback;
