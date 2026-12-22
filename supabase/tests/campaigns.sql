-- Teste de Campanhas: só owner/admin, isolamento entre clínicas, destinatários protegidos e descadastro.
-- Rode depois das migrações 0001 a 0006. Termina em ROLLBACK. Falha = "FALHOU: ...".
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
insert into public.contacts (id, organization_id, name, phone) values
  ('cccccccc-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Paciente A', '5511988887777'),
  ('cccccccc-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000001', 'Paciente B', '5511988886666');
insert into public.campaigns (id, organization_id, name, template_name, body_preview, created_by) values
  ('99999999-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'Campanha A', 'lembrete_retorno', 'Olá {{1}}', '00000000-0000-0000-0000-0000000000a1'),
  ('99999999-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000001', 'Campanha B', 'lembrete_retorno', 'Olá {{1}}', '00000000-0000-0000-0000-0000000000b1');
insert into public.campaign_recipients (organization_id, campaign_id, contact_id) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '99999999-0000-0000-0000-0000000000a1', 'cccccccc-0000-0000-0000-0000000000a1'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '99999999-0000-0000-0000-0000000000b1', 'cccccccc-0000-0000-0000-0000000000b1');

do $$
begin
  begin
    insert into public.campaign_recipients (organization_id, campaign_id, contact_id) values ('aaaaaaaa-0000-0000-0000-000000000001', '99999999-0000-0000-0000-0000000000a1', 'cccccccc-0000-0000-0000-0000000000b1');
    raise exception 'FALHOU: destinatário de B em campanha de A';
  exception when raise_exception then if sqlerrm like 'FALHOU%' then raise; end if;
  end;
  begin
    insert into public.campaigns (organization_id, name, template_name, body_preview) values ('aaaaaaaa-0000-0000-0000-000000000001', 'X', 'Nome Com Espaço', 'x');
    raise exception 'FALHOU: nome de modelo inválido aceito';
  exception when check_violation then null;
  end;
end $$;

-- Atendente de A: não vê nem cria campanhas
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.campaigns;
  if n <> 0 then raise exception 'FALHOU: atendente vê % campanhas', n; end if;
  select count(*) into n from public.campaign_recipients;
  if n <> 0 then raise exception 'FALHOU: atendente vê destinatários'; end if;
  begin
    insert into public.campaigns (organization_id, name, template_name, body_preview) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Nova', 'modelo', 'x');
    raise exception 'FALHOU: atendente criou campanha';
  exception when insufficient_privilege then null;
  end;
  -- descadastro pela ficha é permitido para a equipe
  update public.contacts set opt_out = true where id = 'cccccccc-0000-0000-0000-0000000000a1';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FALHOU: atendente não marcou descadastro'; end if;
end $$;

-- Dono de A
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.campaigns;
  if n <> 1 then raise exception 'FALHOU: dono de A vê % campanhas (esperado 1)', n; end if;
  select count(*) into n from public.campaign_recipients;
  if n <> 1 then raise exception 'FALHOU: dono de A vê % destinatários (esperado 1)', n; end if;
  if (select opt_out_at from public.contacts where id = 'cccccccc-0000-0000-0000-0000000000a1') is null then
    raise exception 'FALHOU: data do descadastro não registrada';
  end if;
  if not exists (select 1 from public.contact_events where contact_id = 'cccccccc-0000-0000-0000-0000000000a1' and body = 'Não quer receber campanhas') then
    raise exception 'FALHOU: descadastro fora do histórico';
  end if;

  insert into public.campaigns (organization_id, name, template_name, body_preview, created_by)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 'Nova', 'modelo', 'x', '00000000-0000-0000-0000-0000000000a1');
  begin
    insert into public.campaigns (organization_id, name, template_name, body_preview, created_by, status)
      values ('aaaaaaaa-0000-0000-0000-000000000001', 'Burla', 'modelo', 'x', '00000000-0000-0000-0000-0000000000a1', 'concluida');
    raise exception 'FALHOU: criou campanha já concluída';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.campaigns set sent = 999 where id = '99999999-0000-0000-0000-0000000000a1';
    raise exception 'FALHOU: alterou contadores pelo cliente';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.campaign_recipients (organization_id, campaign_id, contact_id) values ('aaaaaaaa-0000-0000-0000-000000000001', '99999999-0000-0000-0000-0000000000a1', 'cccccccc-0000-0000-0000-0000000000a1');
    raise exception 'FALHOU: inseriu destinatário pelo cliente';
  exception when insufficient_privilege then null;
  end;
  update public.campaigns set status = 'cancelada' where id = '99999999-0000-0000-0000-0000000000b1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: dono de A cancelou campanha de B'; end if;
end $$;

reset role;
select 'campaigns.sql: todas as verificações passaram' as resultado;
rollback;
