-- MED.IA · Horários de atendimento de cada profissional, bloqueio de horário duplicado e aviso ao remarcar.
-- Aplicada depois da 0016; uma não depende da outra.

/* ---------- Agenda: horários do profissional e horário duplicado ---------- */

-- Sem nenhuma linha, o profissional não tem limite de horário. Minutos desde a meia-noite, em Brasília.
create table public.professional_hours (
  organization_id uuid not null,
  user_id uuid not null,
  weekday smallint not null check (weekday between 1 and 7), -- 1 = segunda
  start_min int not null check (start_min between 0 and 1439),
  end_min int not null check (end_min between 1 and 1440),
  primary key (organization_id, user_id, weekday, start_min),
  check (end_min > start_min),
  foreign key (organization_id, user_id) references public.memberships (organization_id, user_id) on delete cascade
);
alter table public.professional_hours enable row level security;
revoke all on public.professional_hours from anon, authenticated;
grant select on public.professional_hours to authenticated;
create policy professional_hours_select on public.professional_hours for select to authenticated
  using (public.is_member(organization_id));

-- Troca todos os horários de uma pessoa de uma vez. p_hours: [{"weekday","start","end"}].
create function public.save_professional_hours(p_org uuid, p_user uuid, p_hours jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.professional_hours where organization_id = p_org and user_id = p_user;
  insert into public.professional_hours (organization_id, user_id, weekday, start_min, end_min)
    select p_org, p_user, (x ->> 'weekday')::smallint, (x ->> 'start')::int, (x ->> 'end')::int from jsonb_array_elements(p_hours) x;
end $$;
revoke execute on function public.save_professional_hours(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.save_professional_hours(uuid, uuid, jsonb) to service_role;

-- Encaixe: a equipe decidiu marcar mesmo com o horário ocupado ou fora do expediente.
alter table public.appointments add column fit_in boolean not null default false;
grant update (fit_in) on public.appointments to authenticated;

create function public.check_appointment_slot() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_end timestamptz := new.starts_at + make_interval(mins => new.duration_min); v_local timestamp; v_min int;
begin
  if new.fit_in or new.status in ('cancelado', 'faltou') then return new; end if;
  -- Quem não é da clínica é recusado pelo RLS logo depois; aqui não descobre o que há na agenda.
  if auth.uid() is not null and not public.is_member(new.organization_id) then return new; end if;
  -- Mudar só a situação de um horário que já valia não confere de novo.
  if tg_op = 'UPDATE' and old.status not in ('cancelado', 'faltou') and not old.fit_in
     and new.starts_at = old.starts_at and new.duration_min = old.duration_min
     and new.professional_id is not distinct from old.professional_id then
    return new;
  end if;
  -- Duas pessoas marcando ao mesmo tempo: uma espera a outra.
  if new.professional_id is not null then perform pg_advisory_xact_lock(hashtextextended(new.professional_id::text, 0)); end if;
  perform pg_advisory_xact_lock(hashtextextended(new.contact_id::text, 1));
  if exists (select 1 from public.appointments a
              where a.contact_id = new.contact_id and a.id <> new.id and a.status not in ('cancelado', 'faltou')
                and a.starts_at > new.starts_at - interval '8 hours' and a.starts_at < v_end
                and a.starts_at + make_interval(mins => a.duration_min) > new.starts_at) then
    raise exception 'contact_busy' using errcode = 'P0001';
  end if;
  if new.professional_id is null then return new; end if;
  if exists (select 1 from public.appointments a
              where a.organization_id = new.organization_id and a.professional_id = new.professional_id and a.id <> new.id
                and a.status not in ('cancelado', 'faltou')
                and a.starts_at > new.starts_at - interval '8 hours' and a.starts_at < v_end -- 8 h é a duração máxima
                and a.starts_at + make_interval(mins => a.duration_min) > new.starts_at) then
    raise exception 'slot_taken' using errcode = 'P0001';
  end if;
  v_local := new.starts_at at time zone 'America/Sao_Paulo';
  v_min := extract(hour from v_local)::int * 60 + extract(minute from v_local)::int;
  if exists (select 1 from public.professional_hours h where h.organization_id = new.organization_id and h.user_id = new.professional_id)
     and not exists (select 1 from public.professional_hours h
                      where h.organization_id = new.organization_id and h.user_id = new.professional_id
                        and h.weekday = extract(isodow from v_local) and h.start_min <= v_min and h.end_min >= v_min + new.duration_min) then
    raise exception 'out_of_hours' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger appointments_slot before insert or update on public.appointments
  for each row execute function public.check_appointment_slot();
revoke execute on function public.check_appointment_slot() from public, anon, authenticated;

-- Igual à 0005, mas só confere o profissional quando ele muda: quem saiu da equipe não trava os horários que já tinha.
create or replace function public.check_appointment_org() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.contacts c where c.id = new.contact_id and c.organization_id = new.organization_id) then
    raise exception 'cross_org_reference' using errcode = 'P0001';
  end if;
  if new.professional_id is not null and (tg_op = 'INSERT' or new.professional_id is distinct from old.professional_id) and not exists (
       select 1 from public.memberships m where m.user_id = new.professional_id and m.organization_id = new.organization_id) then
    raise exception 'professional_not_member' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' then
    if new.organization_id <> old.organization_id or new.contact_id <> old.contact_id then
      raise exception 'appointment_immutable' using errcode = 'P0001';
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;

/* ---------- Remarcou: avisa a data nova ---------- */

-- Igual à 0014, e agora mudar o dia ou a hora também vale como "marcado".
create or replace function public.automation_appointment_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_moved boolean := tg_op = 'UPDATE' and new.starts_at <> old.starts_at and new.status = 'agendado';
begin
  if tg_op = 'UPDATE' and new.status = old.status and not v_moved then return null; end if;
  -- O aviso anterior era da data antiga: não conta como repetido.
  if v_moved then
    update public.automation_runs z set appointment_id = null from public.automation_rules u
     where z.appointment_id = new.id and u.id = z.rule_id and u.on_appointment = 'marcado';
  end if;
  insert into public.automation_events (organization_id, rule_id, contact_id, appointment_id)
    select new.organization_id, u.id, new.contact_id, new.id from public.automation_rules u
     where u.organization_id = new.organization_id and u.active and u.kind = 'agendamento'
       and u.on_appointment = case when (tg_op = 'INSERT' or v_moved) and new.status = 'agendado' then 'marcado' else new.status::text end
  on conflict (rule_id, contact_id, appointment_id) do update set created_at = now();
  return null;
end $$;
drop trigger appointments_automation on public.appointments;
create trigger appointments_automation after insert or update of status, starts_at on public.appointments
  for each row execute function public.automation_appointment_event();
