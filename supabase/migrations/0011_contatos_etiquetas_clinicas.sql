-- MED.IA · Contatos da agenda do celular, contato ligado à etiqueta do WhatsApp e Super Admin em qualquer clínica.

/* ---------- Super Admin entra em qualquer clínica ativa ---------- */
-- Quem usa: a tela "Clínicas" (Super Admin). Cada entrada fica em audit_logs (organization.entered).
-- Clínica suspensa continua fechada para todos.

create or replace function public.is_member(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organizations o
     where o.id = org and o.status = 'active'
       and (exists (select 1 from public.memberships m where m.organization_id = o.id and m.user_id = auth.uid())
            or public.is_super_admin()))
$$;

create or replace function public.has_org_role(org uuid, roles public.app_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organizations o
     where o.id = org and o.status = 'active'
       and (exists (select 1 from public.memberships m
                     where m.organization_id = o.id and m.user_id = auth.uid() and m.role = any (roles))
            or public.is_super_admin()))
$$;

/* ---------- Mesma pessoa com e sem o 9 ---------- */
-- Mesma regra de phoneVariants (src/modules/whatsapp/webhook.ts).

create function public.phone_key(p text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select case when p ~ '^55[0-9]{2}9[0-9]{8}$' then left(p, 4) || substr(p, 6) else p end
$$;
revoke execute on function public.phone_key(text) from public, anon;
grant execute on function public.phone_key(text) to authenticated, service_role;
create index contacts_phone_key on public.contacts (organization_id, public.phone_key(phone));
create index whatsapp_label_people_key on public.whatsapp_label_people (public.phone_key(phone));

/* ---------- Origem "agenda": está na agenda do celular e ainda não conversou ---------- */

alter table public.contacts drop constraint contacts_source_check;
alter table public.contacts add constraint contacts_source_check
  check (source in ('manual', 'whatsapp', 'site', 'indicacao', 'outro', 'agenda'));

-- Na primeira conversa deixa de ser só agenda: passa a aparecer no quadro e no público das campanhas.
create function public.contact_started_talking() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.contacts set source = 'whatsapp' where id = new.contact_id and source = 'agenda';
  return null;
end $$;
create trigger conversations_started after insert on public.conversations
  for each row execute function public.contact_started_talking();
revoke execute on function public.contact_started_talking() from public, anon, authenticated;

-- p_people: [{"phone","name"}]. Só acrescenta; de quem já existe, troca apenas o nome provisório.
create function public.import_whatsapp_contacts(p_org uuid, p_people jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_own text;
begin
  select phone into v_own from public.whatsapp_web_connections
   where organization_id = p_org and mode = 'servidor' and phone is not null for no key update;
  if not found then return; end if;

  update public.contacts c set name = x.name
    from jsonb_to_recordset(p_people) as x(phone text, name text)
   where c.organization_id = p_org and public.phone_key(c.phone) = public.phone_key(x.phone)
     and c.name ~ '^WhatsApp \d{4}$' and x.name !~ '^WhatsApp \d{4}$';

  insert into public.contacts (organization_id, name, phone, source, created_by)
    select distinct on (public.phone_key(x.phone)) p_org, x.name, x.phone, 'agenda', null
      from jsonb_to_recordset(p_people) as x(phone text, name text)
     where public.phone_key(x.phone) <> public.phone_key(v_own)
       and not exists (select 1 from public.contacts c
                        where c.organization_id = p_org and public.phone_key(c.phone) = public.phone_key(x.phone))
     order by public.phone_key(x.phone)
  on conflict (organization_id, phone) do nothing;
end $$;
revoke execute on function public.import_whatsapp_contacts(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.import_whatsapp_contacts(uuid, jsonb) to service_role;

/* ---------- Etiqueta do WhatsApp ligada ao contato, para filtrar ---------- */

create table public.contact_whatsapp_labels (
  contact_id uuid not null references public.contacts (id) on delete cascade,
  label_id uuid not null references public.whatsapp_labels (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  primary key (contact_id, label_id)
);
create index contact_whatsapp_labels_label on public.contact_whatsapp_labels (label_id);
alter table public.contact_whatsapp_labels enable row level security;
revoke all on public.contact_whatsapp_labels from anon, authenticated;
grant select on public.contact_whatsapp_labels to authenticated;
create policy contact_whatsapp_labels_select on public.contact_whatsapp_labels for select to authenticated
  using (public.is_member(organization_id));

create function public.link_contact_labels() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    delete from public.contact_whatsapp_labels where contact_id = new.id;
  end if;
  insert into public.contact_whatsapp_labels (contact_id, label_id, organization_id)
    select new.id, l.id, new.organization_id
      from public.whatsapp_label_people p join public.whatsapp_labels l on l.id = p.label_id
     where public.phone_key(p.phone) = public.phone_key(new.phone) and l.organization_id = new.organization_id
  on conflict do nothing;
  return null;
end $$;
create trigger contacts_labels_ins after insert on public.contacts
  for each row execute function public.link_contact_labels();
create trigger contacts_labels_upd after update of phone on public.contacts
  for each row when (new.phone <> old.phone) execute function public.link_contact_labels();
revoke execute on function public.link_contact_labels() from public, anon, authenticated;

-- Igual à 0009, e agora também cadastra quem acabou de receber etiqueta e refaz a ligação com os contatos.
create or replace function public.replace_whatsapp_labels(p_org uuid, p_labels jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_before text[]; v_new jsonb;
begin
  -- Uma troca por vez; também barra a clínica que desconectou no meio do caminho.
  perform 1 from public.whatsapp_web_connections
   where organization_id = p_org and mode = 'servidor' and phone is not null for no key update;
  if not found then return; end if;

  select coalesce(array_agg(distinct public.phone_key(p.phone)), '{}') into v_before
    from public.whatsapp_label_people p join public.whatsapp_labels l on l.id = p.label_id
   where l.organization_id = p_org;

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

  delete from public.contact_whatsapp_labels where organization_id = p_org;
  insert into public.contact_whatsapp_labels (contact_id, label_id, organization_id)
    select c.id, l.id, p_org
      from public.whatsapp_labels l
      join public.whatsapp_label_people p on p.label_id = l.id
      join public.contacts c on c.organization_id = p_org and public.phone_key(c.phone) = public.phone_key(p.phone)
     where l.organization_id = p_org
  on conflict do nothing;

  -- Só quem acabou de ser etiquetado: contato apagado pela equipe não volta a cada mudança de etiqueta.
  select jsonb_agg(jsonb_build_object('phone', p.phone, 'name',
           case when length(trim(p.name)) >= 2 then trim(p.name) else 'WhatsApp ' || right(p.phone, 4) end)) into v_new
    from public.whatsapp_label_people p join public.whatsapp_labels l on l.id = p.label_id
   where l.organization_id = p_org and not public.phone_key(p.phone) = any (v_before);
  if v_new is not null then perform public.import_whatsapp_contacts(p_org, v_new); end if;
end $$;

/* ---------- Assistente: igual à 0010, sem responder quem veio da agenda ---------- */

create or replace function public.ai_due(p_org uuid) returns table (conversation_id uuid, message_id bigint)
language sql stable security definer set search_path = '' as $$
  select cv.id, l.id
    from public.ai_settings s
    join public.conversations cv on cv.organization_id = s.organization_id
    join public.contacts ct on ct.id = cv.contact_id
    left join public.ai_conversations a on a.conversation_id = cv.id
    cross join lateral (
      select m.id, m.direction, m.created_at from public.messages m
       where m.conversation_id = cv.id and m.direction <> 'system'
       order by m.created_at desc, m.id desc limit 1) l
    cross join lateral (select now() at time zone 'America/Sao_Paulo' as t) h
   where s.organization_id = p_org and s.enabled
     and cv.status = 'open' and cv.assignee_id is null and not ct.opt_out
     and cv.last_inbound_at > greatest(now() - interval '6 hours', s.enabled_at)
     and l.direction = 'in'
     and (a.conversation_id is null
          or (a.state = 'ativa' and a.replies < 8 and a.handled_message_id is distinct from l.id
              and (a.claimed_at is null or a.claimed_at < now() - interval '2 minutes')))
     and l.created_at < now() - case
           when a.replies > 0 then interval '15 seconds' -- a pessoa pode escrever em várias mensagens
           when extract(hour from h.t) >= s.open_hour and extract(hour from h.t) < s.close_hour
                and (s.weekend or extract(isodow from h.t) < 6) then make_interval(mins => s.wait_minutes)
           else interval '20 seconds' end
     and not exists (select 1 from public.messages m join public.conversations o on o.id = m.conversation_id
                      where o.contact_id = cv.contact_id and m.direction = 'out' and not m.ai)
     -- Quem já estava na agenda do celular não é primeiro contato: fica para a equipe.
     and not exists (select 1 from public.contact_events e
                      where e.contact_id = ct.id and e.kind = 'created' and e.meta ->> 'source' = 'agenda')
     and (select count(*) from public.ai_usage u
           where u.organization_id = p_org and u.agent = 'primeiro_contato'
             and u.created_at >= date_trunc('month', h.t) at time zone 'America/Sao_Paulo') < s.monthly_limit;
$$;
