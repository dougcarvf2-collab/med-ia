-- Teste de isolamento entre organizações. Rode no SQL Editor do Supabase (ou psql) depois da migração.
-- Tudo acontece dentro de uma transação e termina em ROLLBACK: não deixa dados.
-- Se alguma verificação falhar, o script para com "FALHOU: ...".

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

-- Dono da clinica A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);

do $$
declare n int;
begin
  select count(*) into n from public.organizations;
  if n <> 1 then raise exception 'FALHOU: dono de A enxerga % organizacoes (esperado 1)', n; end if;
  select count(*) into n from public.memberships where organization_id = 'bbbbbbbb-0000-0000-0000-000000000001';
  if n <> 0 then raise exception 'FALHOU: dono de A enxerga vinculos de B'; end if;
  update public.organizations set name = 'Clinica A renomeada' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FALHOU: dono de A nao conseguiu renomear a propria clinica'; end if;
  update public.organizations set name = 'invadida' where id = 'bbbbbbbb-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: dono de A alterou a clinica B'; end if;
end $$;

-- Escalada de privilegio: ninguem vira super admin pelo cliente
do $$
begin
  begin
    update public.profiles set is_super_admin = true where id = auth.uid();
    raise exception 'FALHOU: usuario conseguiu se tornar super admin';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.memberships (organization_id, user_id, role)
      values ('aaaaaaaa-0000-0000-0000-000000000001', auth.uid(), 'owner');
    raise exception 'FALHOU: usuario inseriu vinculo direto';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Atendente da clinica A nao renomeia a clinica
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
do $$
declare n int;
begin
  update public.organizations set name = 'hack' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: atendente renomeou a clinica'; end if;
end $$;

-- Anonimo nao le nada
reset role;
set local role anon;
do $$
begin
  begin
    perform 1 from public.organizations;
    raise exception 'FALHOU: anonimo leu organizacoes';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
select 'OK: isolamento entre organizacoes verificado' as resultado;
rollback;
