-- Teste da Agenda: isolamento entre clínicas e regras do banco. Rode depois das migrações 0001 a 0005.
-- Termina em ROLLBACK. Falha = "FALHOU: ...".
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
insert into public.appointments (id, organization_id, contact_id, professional_id, starts_at) values
  ('dddddddd-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', now()),
  ('dddddddd-0000-0000-0000-0000000000b1', 'bbbbbbbb-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-0000000000b1', null, now());

do $$
begin
  begin
    insert into public.appointments (organization_id, contact_id, starts_at) values ('aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-0000000000b1', now());
    raise exception 'FALHOU: horário de A com contato de B';
  exception when raise_exception then if sqlerrm like 'FALHOU%' then raise; end if;
  end;
  begin
    insert into public.appointments (organization_id, contact_id, professional_id, starts_at) values ('aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', now());
    raise exception 'FALHOU: profissional de outra clínica';
  exception when raise_exception then if sqlerrm like 'FALHOU%' then raise; end if;
  end;
end $$;

-- Atendente de A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
do $$
declare n int;
begin
  select count(*) into n from public.appointments;
  if n <> 1 then raise exception 'FALHOU: atendente de A vê % horários (esperado 1)', n; end if;

  insert into public.appointments (organization_id, contact_id, starts_at, kind) values ('aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-0000000000a1', now() + interval '1 day', 'retorno');
  update public.appointments set status = 'confirmado' where id = 'dddddddd-0000-0000-0000-0000000000a1';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FALHOU: atendente não confirmou horário'; end if;

  update public.appointments set status = 'cancelado' where id = 'dddddddd-0000-0000-0000-0000000000b1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: atendente de A alterou horário de B'; end if;

  delete from public.appointments where id = 'dddddddd-0000-0000-0000-0000000000a1';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: atendente apagou horário (só owner/admin)'; end if;

  begin
    insert into public.appointments (organization_id, contact_id, starts_at) values ('bbbbbbbb-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-0000000000b1', now());
    raise exception 'FALHOU: atendente de A criou horário em B';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.appointments set organization_id = 'bbbbbbbb-0000-0000-0000-000000000001' where id = 'dddddddd-0000-0000-0000-0000000000a1';
    raise exception 'FALHOU: trocou a clínica do horário';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Dono de A apaga
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
do $$
declare n int;
begin
  delete from public.appointments where id = 'dddddddd-0000-0000-0000-0000000000a1';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FALHOU: dono não apagou horário'; end if;
end $$;

reset role;
select 'agenda.sql: todas as verificações passaram' as resultado;
rollback;
