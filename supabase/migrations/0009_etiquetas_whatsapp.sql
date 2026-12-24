-- MED.IA · Etiquetas do WhatsApp (listas, no WhatsApp comum) como público de campanha.
-- O conector do servidor lê as etiquetas do celular e manda a foto completa a cada mudança. Só leitura:
-- nada volta para o WhatsApp. Quem está etiquetado só vira contato quando a campanha da etiqueta começa.

create table public.whatsapp_labels (
  id uuid primary key default gen_random_uuid(), -- muda a cada conexão nova: campanha antiga não pega etiqueta de outro número
  organization_id uuid not null references public.whatsapp_web_connections (organization_id) on delete cascade,
  wa_id text not null,
  name text not null check (length(name) between 1 and 100),
  unresolved int not null default 0, -- conversas etiquetadas em que o WhatsApp não informou o telefone
  unique (organization_id, wa_id)
);
create table public.whatsapp_label_people (
  label_id uuid not null references public.whatsapp_labels (id) on delete cascade,
  phone text not null check (phone ~ '^[1-9][0-9]{7,14}$'),
  name text check (name is null or length(name) <= 120),
  primary key (label_id, phone)
);
-- Telefones de quem ainda não é contato: só o servidor lê.
alter table public.whatsapp_labels enable row level security;
alter table public.whatsapp_label_people enable row level security;
revoke all on public.whatsapp_labels, public.whatsapp_label_people from anon, authenticated;

-- p_labels: [{"id","name","unresolved","people":[{"phone","name"}]}]. Troca tudo de uma vez.
create function public.replace_whatsapp_labels(p_org uuid, p_labels jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  -- Uma troca por vez; também barra a clínica que desconectou no meio do caminho.
  perform 1 from public.whatsapp_web_connections
   where organization_id = p_org and mode = 'servidor' and phone is not null for no key update;
  if not found then return; end if;

  delete from public.whatsapp_labels l
   where l.organization_id = p_org
     and not exists (select 1 from jsonb_array_elements(p_labels) x where x ->> 'id' = l.wa_id);
  insert into public.whatsapp_labels as l (organization_id, wa_id, name, unresolved)
    select p_org, x ->> 'id', x ->> 'name', coalesce((x ->> 'unresolved')::int, 0) from jsonb_array_elements(p_labels) x
  on conflict (organization_id, wa_id) do update set name = excluded.name, unresolved = excluded.unresolved;

  delete from public.whatsapp_label_people p using public.whatsapp_labels l
   where p.label_id = l.id and l.organization_id = p_org;
  insert into public.whatsapp_label_people (label_id, phone, name)
    select l.id, y ->> 'phone', y ->> 'name'
      from jsonb_array_elements(p_labels) x
      join public.whatsapp_labels l on l.organization_id = p_org and l.wa_id = x ->> 'id'
      cross join lateral jsonb_array_elements(x -> 'people') y
  on conflict do nothing;
end $$;

-- Desconectou, trocou de número ou de forma de conexão: as etiquetas antigas não valem mais.
create function public.clear_whatsapp_labels() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.whatsapp_labels where organization_id = new.organization_id;
  return new;
end $$;
create trigger whatsapp_labels_clear after update of phone, mode on public.whatsapp_web_connections
  for each row
  when ((old.phone is not null and new.phone is distinct from old.phone) or new.mode <> old.mode)
  execute function public.clear_whatsapp_labels();

revoke execute on function public.replace_whatsapp_labels(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.clear_whatsapp_labels() from public, anon, authenticated;
grant execute on function public.replace_whatsapp_labels(uuid, jsonb) to service_role;

-- Campanha pelo WhatsApp Web: só entre 8h e 20h, a menos que a clínica desmarque.
alter table public.campaigns add column day_only boolean not null default true;
