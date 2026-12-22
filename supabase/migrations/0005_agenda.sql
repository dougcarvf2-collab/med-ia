-- MED.IA · Agenda (horários administrativos da clínica)
-- Só dados de agendamento: quem, quando, tipo e situação. Nada clínico (não é prontuário).

create type public.appointment_status as enum ('agendado', 'confirmado', 'concluido', 'faltou', 'cancelado');

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  contact_id uuid not null references public.contacts (id) on delete cascade,
  professional_id uuid references auth.users (id) on delete set null,
  starts_at timestamptz not null,
  duration_min int not null default 30 check (duration_min between 5 and 480),
  kind text not null default 'consulta' check (kind in ('primeira_consulta', 'consulta', 'retorno', 'avaliacao', 'outro')),
  status public.appointment_status not null default 'agendado',
  notes text check (notes is null or length(notes) <= 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index appointments_org_start_idx on public.appointments (organization_id, starts_at);
create index appointments_contact_idx on public.appointments (contact_id, starts_at desc);

create function public.check_appointment_org() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.contacts c where c.id = new.contact_id and c.organization_id = new.organization_id) then
    raise exception 'cross_org_reference' using errcode = 'P0001';
  end if;
  if new.professional_id is not null and not exists (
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
create trigger appointments_org before insert or update on public.appointments
  for each row execute function public.check_appointment_org();
revoke execute on function public.check_appointment_org() from public, anon, authenticated;

alter table public.appointments enable row level security;
revoke all on public.appointments from anon, authenticated;
grant select, insert, delete on public.appointments to authenticated;
grant update (professional_id, starts_at, duration_min, kind, status, notes) on public.appointments to authenticated;

create policy appointments_select on public.appointments for select to authenticated
  using (public.is_member(organization_id));
create policy appointments_insert on public.appointments for insert to authenticated
  with check (public.is_member(organization_id) and created_by = auth.uid());
create policy appointments_update on public.appointments for update to authenticated
  using (public.is_member(organization_id)) with check (public.is_member(organization_id));
create policy appointments_delete on public.appointments for delete to authenticated
  using (public.has_org_role(organization_id, array['owner', 'admin']::public.app_role[]));
