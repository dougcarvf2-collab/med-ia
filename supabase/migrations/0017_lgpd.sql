-- MED.IA · LGPD: exclusão de contato com espera de 7 dias, prazo de guarda das mensagens e segunda etapa no login.

/* ---------- Segunda etapa no login ---------- */

-- Quem cadastrou o aplicativo de códigos só alcança dados depois de digitar o código (sessão aal2),
-- mesmo falando direto com a API. Quem não cadastrou segue igual; quem é obrigado a cadastrar é cobrado pelo site.
create function public.mfa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified')
$$;
revoke execute on function public.mfa_ok() from public, anon, authenticated;

-- Iguais à 0001 e à 0013, com a segunda etapa.
create or replace function public.is_super_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.is_super_admin from public.profiles p where p.id = auth.uid()), false) and public.mfa_ok()
$$;

create or replace function public.is_member(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organizations o
     where o.id = org and o.status = 'active'
       and (exists (select 1 from public.memberships m where m.organization_id = o.id and m.user_id = auth.uid())
            or public.reaches_org(o.id, o.account_id)))
    and public.mfa_ok()
$$;

create or replace function public.has_org_role(org uuid, roles public.app_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organizations o
     where o.id = org and o.status = 'active'
       and (exists (select 1 from public.memberships m
                     where m.organization_id = o.id and m.user_id = auth.uid() and m.role = any (roles))
            or ('owner' = any (roles) and public.reaches_org(o.id, o.account_id))))
    and public.mfa_ok()
$$;

/* ---------- Exclusão de contato: vale depois de 7 dias ---------- */

alter table public.contacts add column delete_after timestamptz;
create index contacts_delete_after on public.contacts (delete_after) where delete_after is not null;
-- Excluir só pelo servidor, com a espera.
revoke delete on public.contacts from authenticated;

-- Durante a espera, a clínica não manda nada automático para a pessoa.
create function public.contact_deleting() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.opt_out := true;
  return new;
end $$;
create trigger contacts_deleting before update of opt_out, delete_after on public.contacts
  for each row when (new.delete_after is not null) execute function public.contact_deleting();

-- Marca a exclusão e cancela as mensagens agendadas. Pedir de novo não aumenta a espera.
create function public.request_contact_deletion(p_org uuid, p_contact uuid) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare v_at timestamptz;
begin
  update public.contacts set delete_after = coalesce(delete_after, now() + interval '7 days'), opt_out = true
   where id = p_contact and organization_id = p_org returning delete_after into v_at;
  if v_at is not null then
    update public.scheduled_messages s set status = 'cancelada' from public.conversations c
     where c.id = s.conversation_id and c.contact_id = p_contact and s.status = 'agendada';
  end if;
  return v_at;
end $$;

-- Quem foi excluído continua etiquetado no celular da clínica: aqui o telefone e o nome não entram de novo.
create function public.label_person_removed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.whatsapp_labels l join public.removed_contacts r on r.organization_id = l.organization_id
              where l.id = new.label_id and r.phone_hash = public.removed_phone_hash(l.organization_id, new.phone)) then
    return null;
  end if;
  return new;
end $$;
create trigger whatsapp_label_people_removed before insert on public.whatsapp_label_people
  for each row execute function public.label_person_removed();

/* ---------- Prazo de guarda das mensagens ---------- */

-- Nulo: guarda sem prazo, como até agora. A mudança também espera 7 dias para começar a apagar.
alter table public.organizations
  add column message_retention_months int check (message_retention_months in (6, 12, 24, 60)),
  add column message_retention_set_at timestamptz;
create index messages_org_created on public.messages (organization_id, created_at);

-- Mensagem anterior a esta data não é guardada. Nulo: sem limite.
create function public.message_cutoff(p_org uuid) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select now() - make_interval(months => o.message_retention_months) from public.organizations o
   where o.id = p_org and o.message_retention_set_at < now() - interval '7 days'
$$;

-- Ler o QR code de novo traz conversas antigas do celular: o que passou do prazo não volta.
create function public.message_too_old() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.created_at < public.message_cutoff(new.organization_id) then return null; end if;
  return new;
end $$;
create trigger messages_too_old before insert on public.messages
  for each row when (new.created_at < now() - interval '5 months') execute function public.message_too_old();

/* ---------- Limpeza ---------- */

-- De hora em hora, em partes: o que não couber fica para a próxima.
create function public.purge_expired_data() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c record; o record; n int; v_contacts int := 0; v_messages int := 0; v_conversations int := 0;
begin
  for c in select id, organization_id, phone from public.contacts where delete_after <= now()
            order by delete_after limit 200 for update skip locked loop
    delete from public.ai_questions q using public.conversations cv where cv.id = q.conversation_id and cv.contact_id = c.id;
    delete from public.whatsapp_label_people p using public.whatsapp_labels l
     where l.id = p.label_id and l.organization_id = c.organization_id and public.phone_key(p.phone) = public.phone_key(c.phone);
    delete from public.contacts where id = c.id;
    insert into public.audit_logs (organization_id, action, entity, entity_id)
      values (c.organization_id, 'contact.deleted', 'contact', c.id::text);
    v_contacts := v_contacts + 1;
  end loop;

  for o in select x.id, public.message_cutoff(x.id) as cutoff from public.organizations x
            where x.message_retention_months is not null and public.message_cutoff(x.id) is not null loop
    delete from public.messages where id in (
      select m.id from public.messages m where m.organization_id = o.id and m.created_at < o.cutoff order by m.created_at limit 5000);
    get diagnostics n = row_count;
    v_messages := v_messages + n;
    delete from public.conversations v where v.id in (
      select cv.id from public.conversations cv
       where cv.organization_id = o.id and cv.last_message_at < o.cutoff
         and not exists (select 1 from public.messages m where m.conversation_id = cv.id)
         and not exists (select 1 from public.scheduled_messages s where s.conversation_id = cv.id and s.status = 'agendada')
       limit 1000);
    get diagnostics n = row_count;
    v_conversations := v_conversations + n;
  end loop;
  return jsonb_build_object('contacts', v_contacts, 'messages', v_messages, 'conversations', v_conversations);
end $$;

revoke execute on function public.contact_deleting(), public.request_contact_deletion(uuid, uuid), public.label_person_removed(),
  public.message_cutoff(uuid), public.message_too_old(), public.purge_expired_data() from public, anon, authenticated;
grant execute on function public.request_contact_deletion(uuid, uuid), public.purge_expired_data() to service_role;

-- O próprio banco chama a limpeza. Fora do Supabase (testes locais), o pg_cron pode não existir.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('medai-limpeza', '17 * * * *', 'select public.purge_expired_data()');
  end if;
end $$;
