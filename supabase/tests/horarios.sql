-- Teste dos horários: duplicado, encaixe e expediente. Rode depois das migrações 0001 a 0015. Termina em ROLLBACK. Falha = "FALHOU: ...".
begin;

insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-owner@teste.local'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b-owner@teste.local');
insert into public.organizations (id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Clinica A'), ('bbbbbbbb-0000-0000-0000-000000000001', 'Clinica B');
insert into public.memberships (organization_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'owner');

create function pg_temp.person(p text, n text default 'Ana Lima') returns uuid language sql as $$
  insert into public.contacts (organization_id, name, phone) values ('aaaaaaaa-0000-0000-0000-000000000001', n, p) returning id $$;
create function pg_temp.fails(q text, e text) returns boolean language plpgsql as $$
begin execute q; return false; exception when others then return sqlerrm like '%' || e || '%'; end $$;

do $$
declare
  a constant uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; u constant uuid := '00000000-0000-0000-0000-0000000000a1';
  -- Segunda-feira distante, às 9h de Brasília.
  mon constant timestamptz := (date_trunc('week', now() at time zone 'America/Sao_Paulo') + interval '14 days 9 hours') at time zone 'America/Sao_Paulo';
  ins constant text := 'insert into public.appointments (organization_id, contact_id, professional_id, starts_at, duration_min, fit_in, created_by) values (%L,%L,%L,%L,%s,%L,%L) ';
  c uuid; d uuid; ap uuid; rl uuid;
begin
  c := pg_temp.person('5581900000001'); d := pg_temp.person('5581900000002', 'Bia Reis');
  execute format(ins, a, c, u, mon, 30, false, u);
  if not pg_temp.fails(format(ins, a, d, u, mon + interval '15 minutes', 30, false, u), 'slot_taken') then raise exception 'FALHOU: aceitou dois no mesmo horário'; end if;
  execute format(ins, a, c, u, mon + interval '30 minutes', 30, false, u); -- encostado vale
  execute format(ins, a, c, u, mon, 30, true, u);                          -- encaixe vale
  execute format(ins, a, d, null, mon, 30, false, u);                      -- sem profissional não confere o profissional
  if not pg_temp.fails(format(ins, a, d, null, mon + interval '10 minutes', 30, false, u), 'contact_busy') then raise exception 'FALHOU: mesmo contato duas vezes'; end if;
  perform public.save_professional_hours(a, u, '[{"weekday":1,"start":480,"end":720}]');
  if not pg_temp.fails(format(ins, a, c, u, mon + interval '2 hours 45 minutes', 30, false, u), 'out_of_hours') then raise exception 'FALHOU: aceitou fora do expediente'; end if;
  if not pg_temp.fails(format(ins, a, c, u, mon + interval '1 day', 30, false, u), 'out_of_hours') then raise exception 'FALHOU: aceitou dia sem expediente'; end if;
  execute format(ins, a, c, u, mon + interval '2 hours 30 minutes', 30, false, u);
  -- Cancelar libera; voltar atrás com o horário ocupado não passa; concluir continua valendo.
  select id into ap from public.appointments where starts_at = mon and professional_id = u and not fit_in;
  delete from public.appointments where fit_in;
  update public.appointments set status = 'cancelado' where id = ap;
  delete from public.appointments where professional_id is null;
  execute format(ins, a, d, u, mon, 30, false, u);
  if not pg_temp.fails(format('update public.appointments set status = %L where id = %L', 'agendado', ap), 'slot_taken') then raise exception 'FALHOU: reativou em cima de outro'; end if;
  perform public.save_professional_hours(a, u, '[]');
  delete from public.appointments;

  -- Remarcar: avisa a data nova mesmo com o aviso antigo de hoje; editar outra coisa não avisa.
  insert into public.automation_rules (organization_id, name, kind, on_appointment, message, active)
    values (a, 'Marcado', 'agendamento', 'marcado', 'Marcado para {dia}, às {hora}.', true) returning id into rl;
  execute format(ins, a, c, u, mon, 30, false, u) || 'returning id' into ap;
  delete from public.automation_events;
  insert into public.automation_runs (organization_id, rule_id, contact_id, appointment_id) values (a, rl, c, ap);
  update public.appointments set notes = 'sala 2' where id = ap;
  if exists (select 1 from public.automation_events) then raise exception 'FALHOU: observação disparou aviso'; end if;
  update public.appointments set starts_at = mon + interval '1 hour' where id = ap;
  if not exists (select 1 from public.automation_events where appointment_id = ap)
     or exists (select 1 from public.automation_runs where appointment_id = ap) then raise exception 'FALHOU: remarcar não avisa'; end if;

  -- Quem saiu da equipe não trava a situação dos horários que já tinha.
  delete from public.memberships where user_id = u;
  update public.appointments set status = 'confirmado' where id = ap;
end $$;
select 'horarios ok';
rollback;
