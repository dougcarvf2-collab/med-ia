-- Teste de planos, contas, papéis e admin master. Rode depois das migrações 0001 a 0013. Termina em ROLLBACK. Falha = "FALHOU: ...".
begin;
insert into auth.users (id, instance_id, aud, role, email)
  select ('00000000-0000-0000-0000-0000000000' || x)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', x || '@teste.local'
    from unnest(array['a1', 'a2', 'a3', 'a4', 'b1', 'b2', 'c1', 'd1', 'd2', 'd3']) x;
update public.profiles set is_super_admin = true where id = '00000000-0000-0000-0000-0000000000c1';

create function pg_temp.u(x text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-0000000000' || x)::uuid $$;
create function pg_temp.org(n text) returns uuid language sql stable security definer as $$ select id from public.organizations where name = n $$;
create function pg_temp.acc(n text) returns uuid language sql stable security definer as $$ select account_id from public.organizations where name = n $$;
create function pg_temp.login(x text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(x), 'role', 'authenticated')::text, true),
         set_config('request.jwt.claim.sub', pg_temp.u(x)::text, true) $$;
-- Roda o comando e confere que o banco recusou com aquele erro.
create function pg_temp.refuses(cmd text, want text) returns void language plpgsql as $$
begin
  begin execute cmd;
  exception when others then
    if sqlerrm !~ want and sqlstate <> want then raise exception 'FALHOU: "%" deu "%" (esperado %)', cmd, sqlerrm, want; end if;
    return;
  end;
  raise exception 'FALHOU: aceitou "%"', cmd;
end $$;

/* ---------- Limites de cada plano ---------- */
do $$
declare s uuid; al uuid; n int;
begin
  perform public.create_organization('Rede Um', 'alpha', pg_temp.u('a1'));
  perform public.add_clinic(pg_temp.acc('Rede Um'), 'Rede Dois');
  perform public.create_organization('Start B', 'start', pg_temp.u('b1'));
  perform public.create_organization('Premium D', 'professional', pg_temp.u('d1')); -- nome antigo do plano
  if (select plan from public.organizations where name = 'Premium D') <> 'premium' then raise exception 'FALHOU: professional não virou premium'; end if;
  if (select plan from public.organizations where name = 'Rede Dois') <> 'alpha' then raise exception 'FALHOU: clínica nova não herdou o plano'; end if;

  s := pg_temp.org('Start B'); al := pg_temp.org('Rede Dois');
  perform pg_temp.refuses(format('select public.add_clinic(%L, %L)', pg_temp.acc('Start B'), 'Outra'), 'clinic_limit_reached');
  perform pg_temp.refuses(format('select public.add_clinic(%L, %L)', pg_temp.acc('Premium D'), 'Outra'), 'clinic_limit_reached');
  perform pg_temp.refuses(format('insert into public.ai_settings (organization_id, enabled) values (%L, true)', s), 'plan_without_ai');
  insert into public.ai_settings (organization_id, enabled) values (s, false), (pg_temp.org('Premium D'), true);
  perform pg_temp.refuses(format('update public.ai_settings set enabled = true where organization_id = %L', s), 'plan_without_ai');
  perform pg_temp.refuses(format('update public.ai_settings set monthly_limit = 2001 where organization_id = %L', s), 'monthly_limit_check');

  insert into public.memberships (organization_id, user_id, role) values (s, pg_temp.u('b2'), 'attendant');
  perform pg_temp.refuses(format('insert into public.memberships (organization_id, user_id, role) values (%L, %L, %L)', s, pg_temp.u('d2'), 'attendant'), 'seat_limit_reached');

  -- Uma pessoa, uma clínica; e nunca em duas contas.
  insert into public.memberships (organization_id, user_id, role) values
    (pg_temp.org('Rede Um'), pg_temp.u('a2'), 'attendant'), (al, pg_temp.u('a3'), 'owner'), (al, pg_temp.u('a4'), 'doctor');
  perform pg_temp.refuses(format('insert into public.memberships (organization_id, user_id, role) values (%L, %L, %L)', al, pg_temp.u('a2'), 'attendant'), 'memberships_one_clinic');
  delete from public.memberships where user_id = pg_temp.u('a1');
  perform pg_temp.refuses(format('insert into public.memberships (organization_id, user_id, role) values (%L, %L, %L)', pg_temp.org('Premium D'), pg_temp.u('a1'), 'owner'), 'user_in_other_account');
  perform pg_temp.refuses(format('insert into public.account_members (user_id, account_id) values (%L, %L)', pg_temp.u('d1'), pg_temp.acc('Rede Um')), 'user_in_other_account');
  insert into public.memberships (organization_id, user_id, role) values (pg_temp.org('Rede Um'), pg_temp.u('a1'), 'owner');

  insert into public.contacts (organization_id, name, phone)
    select o.id, 'Paciente ' || o.name, '55119888877' || lpad((row_number() over (order by o.name))::text, 2, '0')
      from public.organizations o where o.id in (al, s, pg_temp.org('Rede Um'), pg_temp.org('Premium D'));
end $$;

/* ---------- Alpha: todas as clínicas da conta, nenhuma de fora ---------- */
set local role authenticated;
select pg_temp.login('a1');
do $$
declare n int;
begin
  select count(*) into n from public.organizations;
  if n <> 2 then raise exception 'FALHOU: Alpha enxerga % clínicas (esperado 2)', n; end if;
  select count(*) into n from public.contacts;
  if n <> 2 then raise exception 'FALHOU: Alpha enxerga % contatos (esperado 2)', n; end if;
  if public.is_member(pg_temp.org('Start B')) or public.has_org_role(pg_temp.org('Premium D'), array['owner', 'admin']::public.app_role[]) then
    raise exception 'FALHOU: Alpha alcança outra conta'; end if;
  if not public.has_org_role(pg_temp.org('Rede Dois'), array['owner']::public.app_role[]) then raise exception 'FALHOU: Alpha não administra a própria rede'; end if;
  if not exists (select 1 from public.profiles where id = pg_temp.u('a3')) then raise exception 'FALHOU: Alpha não vê a equipe da outra clínica'; end if;
  if exists (select 1 from public.profiles where id = pg_temp.u('d1')) then raise exception 'FALHOU: Alpha vê pessoas de outra conta'; end if;
  update public.contacts set name = 'Invadido' where organization_id = pg_temp.org('Start B');
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: Alpha alterou outra conta'; end if;
  -- Nada disso é aberto ao cliente.
  perform pg_temp.refuses(format('update public.accounts set plan = %L', 'alpha'), '42501');
  perform pg_temp.refuses(format('update public.organizations set plan = %L', 'alpha'), '42501');
  perform pg_temp.refuses(format('update public.organizations set account_id = %L', pg_temp.acc('Rede Um')), '42501');
  perform pg_temp.refuses(format('insert into public.account_members (user_id, account_id) values (auth.uid(), %L)', pg_temp.acc('Start B')), '42501');
  perform pg_temp.refuses(format('insert into public.platform_access (user_id, organization_id, reason) values (auth.uid(), %L, %L)', pg_temp.org('Start B'), 'Invasão'), '42501');
  perform pg_temp.refuses(format('select public.change_account_plan(%L, %L)', pg_temp.acc('Rede Um'), 'alpha'), '42501');
  perform pg_temp.refuses(format('select public.add_clinic(%L, %L)', pg_temp.acc('Rede Um'), 'Outra'), '42501');
  perform pg_temp.refuses(format('select public.set_member_role(%L, auth.uid(), %L)', pg_temp.org('Rede Um'), 'alpha'), '42501');
end $$;

-- Responsável e atendente de uma clínica da rede não abrem as outras.
select pg_temp.login('a3');
do $$ begin
  if (select count(*) from public.organizations) <> 1 or (select count(*) from public.contacts) <> 1 then
    raise exception 'FALHOU: responsável de uma clínica abre a rede'; end if;
end $$;
select pg_temp.login('a2');
do $$ begin
  if (select count(*) from public.organizations) <> 1 or (select count(*) from public.contacts) <> 1 then
    raise exception 'FALHOU: atendente de uma clínica abre a rede'; end if;
end $$;

/* ---------- Médico: só o que é dele ---------- */
reset role;
do $$
declare o uuid := pg_temp.org('Rede Dois'); mine uuid; cv uuid; other uuid; ap uuid;
begin
  insert into public.contacts (organization_id, name, phone) values (o, 'Da conversa', '5511977770001') returning id into mine;
  insert into public.conversations (organization_id, contact_id, assignee_id) values (o, mine, pg_temp.u('a4')) returning id into cv;
  insert into public.messages (organization_id, conversation_id, direction, body) values (o, cv, 'in', 'oi');
  insert into public.contacts (organization_id, name, phone) values (o, 'Da agenda', '5511977770002') returning id into ap;
  insert into public.appointments (organization_id, contact_id, professional_id, starts_at) values (o, ap, pg_temp.u('a4'), now() + interval '1 day');
  insert into public.contacts (organization_id, name, phone) values (o, 'De ninguém', '5511977770003') returning id into other;
  insert into public.conversations (organization_id, contact_id) values (o, other) returning id into cv;
  insert into public.messages (organization_id, conversation_id, direction, body) values (o, cv, 'in', 'segredo');
  insert into public.appointments (organization_id, contact_id, professional_id, starts_at) values (o, other, pg_temp.u('a3'), now() + interval '1 day');
end $$;
set local role authenticated;
select pg_temp.login('a4');
do $$
declare n int; o uuid := pg_temp.org('Rede Dois'); c uuid;
begin
  if (select count(*) from public.conversations) <> 1 then raise exception 'FALHOU: médico vê conversa de outra pessoa'; end if;
  if exists (select 1 from public.messages where body = 'segredo') or not exists (select 1 from public.messages where body = 'oi') then
    raise exception 'FALHOU: mensagens erradas para o médico'; end if;
  if (select count(*) from public.appointments) <> 1 then raise exception 'FALHOU: médico vê a agenda de outra pessoa'; end if;
  if (select string_agg(name, ',' order by name) from public.contacts) <> 'Da agenda,Da conversa' then raise exception 'FALHOU: contatos errados para o médico'; end if;
  if (select count(distinct contact_id) from public.contact_events) <> 2 then raise exception 'FALHOU: histórico errado para o médico'; end if;
  update public.conversations set status = 'closed';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'FALHOU: médico não conclui a própria conversa'; end if;
  perform pg_temp.refuses('update public.conversations set assignee_id = null', 'row-level security');
  update public.contacts set name = 'Mudado'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: médico alterou contato'; end if;
  update public.appointments set status = 'cancelado'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHOU: médico alterou horário'; end if;
  perform pg_temp.refuses(format('insert into public.contacts (organization_id, name, phone) values (%L, %L, %L)', o, 'Novo', '5511977770009'), 'row-level security');
  select id into c from public.contacts limit 1;
  perform pg_temp.refuses(format('insert into public.contact_events (organization_id, contact_id, kind, body) values (%L, %L, %L, %L)', o, c, 'note', 'x'), 'row-level security');
end $$;

/* ---------- Admin master: só com motivo, por tempo limitado e com registro ---------- */
select pg_temp.login('c1');
do $$ begin
  if exists (select 1 from public.contacts) or exists (select 1 from public.messages) then raise exception 'FALHOU: admin master leu dados sem motivo'; end if;
  if (select count(*) from public.organizations) < 4 then raise exception 'FALHOU: admin master não vê a lista de clínicas'; end if;
  perform pg_temp.refuses(format('insert into public.platform_access (user_id, organization_id, reason) values (auth.uid(), %L, %L)', pg_temp.org('Start B'), 'Sem registro'), '42501');
end $$;
reset role;
select pg_temp.refuses(format('insert into public.platform_access (user_id, organization_id, reason) values (%L, %L, %L)', pg_temp.u('c1'), pg_temp.org('Start B'), '   a '), 'reason_check');
insert into public.platform_access (user_id, organization_id, reason) values (pg_temp.u('c1'), pg_temp.org('Start B'), 'Suporte pedido pela clínica');
set local role authenticated;
do $$ begin
  if (select count(distinct organization_id) from public.contacts) <> 1 then raise exception 'FALHOU: acesso do admin master não ficou só na clínica informada'; end if;
end $$;
select pg_temp.login('b1');
do $$ begin
  if not exists (select 1 from public.audit_logs where action = 'organization.entered' and meta ->> 'reason' = 'Suporte pedido pela clínica') then
    raise exception 'FALHOU: a clínica não vê quem entrou e por quê'; end if;
  if exists (select 1 from public.platform_access) then raise exception 'FALHOU: clínica lê os acessos da plataforma'; end if;
end $$;
reset role;
update public.platform_access set expires_at = now() - interval '1 minute';
set local role authenticated;
select pg_temp.login('c1');
do $$ begin
  if exists (select 1 from public.contacts) then raise exception 'FALHOU: acesso vencido continua valendo'; end if;
end $$;
-- Quem não é admin master não ganha acesso nem com o registro.
reset role;
insert into public.platform_access (user_id, organization_id, reason) values (pg_temp.u('b2'), pg_temp.org('Premium D'), 'Tentativa');
set local role authenticated;
select pg_temp.login('b2');
do $$ begin
  if (select count(*) from public.contacts) <> 1 then raise exception 'FALHOU: atendente usou o acesso da plataforma'; end if;
end $$;
reset role;

/* ---------- Troca de plano e de papel ---------- */
do $$
declare al uuid := pg_temp.acc('Rede Um'); d uuid := pg_temp.acc('Premium D'); od uuid := pg_temp.org('Premium D');
begin
  perform pg_temp.refuses(format('select public.change_account_plan(%L, %L)', al, 'premium'), 'clinic_limit_reached');
  perform pg_temp.refuses(format('select public.change_account_plan(%L, %L)', al, 'ouro'), 'clinic_limit_reached|plan_check');
  insert into public.memberships (organization_id, user_id, role) values (od, pg_temp.u('d2'), 'attendant'), (od, pg_temp.u('d3'), 'attendant');
  perform pg_temp.refuses(format('select public.change_account_plan(%L, %L)', d, 'start'), 'seat_limit_reached');
  delete from public.memberships where user_id = pg_temp.u('d3');
  perform public.change_account_plan(d, 'start');
  if (select plan from public.organizations where id = od) <> 'start' or (select enabled from public.ai_settings where organization_id = od) then
    raise exception 'FALHOU: Start ficou com a assistente ligada'; end if;
  perform pg_temp.refuses(format('select public.set_member_role(%L, %L, %L)', od, pg_temp.u('d2'), 'alpha'), 'plan_not_alpha');
  perform pg_temp.refuses(format('select public.set_member_role(%L, %L, %L)', od, pg_temp.u('d1'), 'attendant'), 'last_owner');
  perform public.set_member_role(od, pg_temp.u('d2'), 'doctor');
  perform public.change_account_plan(d, 'alpha');
  if (select count(*) from public.account_members where account_id = d) <> 1 then raise exception 'FALHOU: responsável não virou Alpha'; end if;
  perform public.set_member_role(od, pg_temp.u('d2'), 'alpha');
  perform public.set_member_role(od, pg_temp.u('d1'), 'attendant');
  perform pg_temp.refuses(format('select public.set_member_role(%L, %L, %L)', od, pg_temp.u('d2'), 'owner'), 'last_owner');
  -- Voltou para um plano menor: a conta deixa de abrir outras clínicas, sem apagar ninguém.
  perform public.change_account_plan(d, 'premium');

  update public.organizations set status = 'suspended' where name = 'Rede Dois';
  perform public.change_account_plan(al, 'premium');
  perform pg_temp.refuses(format('update public.organizations set status = %L where name = %L', 'active', 'Rede Dois'), 'clinic_limit_reached');
end $$;
select 'OK' as resultado;
rollback;
