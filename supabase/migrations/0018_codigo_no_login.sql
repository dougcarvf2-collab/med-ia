-- MED.IA · Ajustes da plataforma: o admin master decide se o código do celular é obrigatório no login de quem administra.
-- Começa desligado. Quem cadastrou um aparelho por conta própria continua protegido por mfa_ok() (0017).

create table public.platform_settings (
  id boolean primary key default true check (id),
  mfa_required boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.platform_settings default values;
alter table public.platform_settings enable row level security;

-- Todos os logados leem (o login de cada um depende disso); só o servidor grava.
revoke all on public.platform_settings from anon, authenticated;
grant select on public.platform_settings to authenticated;
grant all on public.platform_settings to service_role;
create policy platform_settings_select on public.platform_settings for select to authenticated using (true);
