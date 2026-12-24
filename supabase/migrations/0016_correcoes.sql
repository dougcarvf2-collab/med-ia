-- MED.IA · Correções do relatório de 24/12/2026: contato excluído não volta sozinho e mensagem recebida gravada de uma vez.
-- Não depende da 0015 (horários), que segue sem aplicar.

/* ---------- Contato excluído ---------- */

-- Guarda só um código do número (não o número nem o nome), para reconhecer a pessoa se ela aparecer de novo.
create table public.removed_contacts (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  phone_hash text not null,
  opt_out boolean not null,
  removed_at timestamptz not null default now(),
  primary key (organization_id, phone_hash)
);
alter table public.removed_contacts enable row level security;
revoke all on public.removed_contacts from anon, authenticated;

create function public.removed_phone_hash(p_org uuid, p_phone text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select encode(sha256(convert_to(p_org::text || ':' || public.phone_key(p_phone), 'UTF8')), 'hex')
$$;

create function public.contact_removed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Clínica apagada inteira: não há o que lembrar.
  insert into public.removed_contacts as r (organization_id, phone_hash, opt_out)
    select o.id, public.removed_phone_hash(o.id, old.phone), old.opt_out
      from public.organizations o where o.id = old.organization_id
  on conflict (organization_id, phone_hash) do update set opt_out = r.opt_out or excluded.opt_out, removed_at = now();
  return null;
end $$;
create trigger contacts_removed after delete on public.contacts
  for each row execute function public.contact_removed();

-- A pessoa escreveu de novo ou a equipe recadastrou: volta com o pedido de não receber mensagens, se havia.
create function public.contact_returned() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_when = 'BEFORE' then
    if not new.opt_out and exists (
      select 1 from public.removed_contacts r
       where r.organization_id = new.organization_id and r.opt_out
         and r.phone_hash = public.removed_phone_hash(new.organization_id, new.phone)) then
      new.opt_out := true;
      new.opt_out_at := now();
    end if;
    return new;
  end if;
  delete from public.removed_contacts r
   where r.organization_id = new.organization_id and r.phone_hash = public.removed_phone_hash(new.organization_id, new.phone);
  return null;
end $$;
create trigger contacts_returned_opt_out before insert on public.contacts
  for each row execute function public.contact_returned();
create trigger contacts_returned after insert on public.contacts
  for each row execute function public.contact_returned();
revoke execute on function public.removed_phone_hash(uuid, text), public.contact_removed(), public.contact_returned()
  from public, anon, authenticated;

-- Igual à 0011, sem recriar quem a equipe excluiu.
create or replace function public.import_whatsapp_contacts(p_org uuid, p_people jsonb) returns void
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
       and not exists (select 1 from public.removed_contacts r
                        where r.organization_id = p_org and r.phone_hash = public.removed_phone_hash(p_org, x.phone))
       and not exists (select 1 from public.contacts c
                        where c.organization_id = p_org and public.phone_key(c.phone) = public.phone_key(x.phone))
     order by public.phone_key(x.phone)
  on conflict (organization_id, phone) do nothing;
end $$;

-- Igual à 0010, sem recriar quem a equipe excluiu depois da última mensagem da conversa.
create or replace function public.import_whatsapp_chats(p_org uuid, p_chats jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare c jsonb; v_contact uuid; v_conv uuid; v_new boolean; v_last jsonb; v_at timestamptz; v_in timestamptz;
begin
  -- Uma importação por vez; também barra a clínica que desconectou no meio do caminho.
  perform 1 from public.whatsapp_web_connections
   where organization_id = p_org and mode = 'servidor' and phone is not null for no key update;
  if not found then return; end if;

  for c in select x from jsonb_array_elements(p_chats) x loop
    v_last := c -> 'messages' -> -1;
    continue when v_last is null;
    v_at := (v_last ->> 'at')::timestamptz;
    select max((m ->> 'at')::timestamptz) into v_in
      from jsonb_array_elements(c -> 'messages') m where not (m ->> 'out')::boolean;

    select id into v_contact from public.contacts
     where organization_id = p_org and phone in (select jsonb_array_elements_text(c -> 'phones')) limit 1;
    continue when v_contact is null and exists (
      select 1 from public.removed_contacts r
       where r.organization_id = p_org and r.phone_hash = public.removed_phone_hash(p_org, c ->> 'phone') and r.removed_at >= v_at);
    if v_contact is null then
      insert into public.contacts (organization_id, name, phone, source, created_by)
      values (p_org, c ->> 'name', c ->> 'phone', 'whatsapp', null)
      on conflict (organization_id, phone) do update set phone = excluded.phone returning id into v_contact;
    elsif not (c ->> 'provisional')::boolean then
      update public.contacts set name = c ->> 'name' where id = v_contact and name ~ '^WhatsApp \d{4}$';
    end if;

    select id into v_conv from public.conversations where contact_id = v_contact
     order by status, last_message_at desc limit 1;
    v_new := v_conv is null;
    if v_new then
      insert into public.conversations (organization_id, contact_id, status, last_message_at)
      values (p_org, v_contact, case when v_at > now() - interval '30 days' then 'open' else 'closed' end::public.conversation_status, v_at)
      returning id into v_conv;
    end if;

    insert into public.messages (organization_id, conversation_id, direction, kind, body, wa_message_id, status, channel, created_at)
      select p_org, v_conv, case when (m ->> 'out')::boolean then 'out' else 'in' end, m ->> 'kind', m ->> 'body',
             m ->> 'id', m ->> 'status', 'web', (m ->> 'at')::timestamptz
        from jsonb_array_elements(c -> 'messages') with ordinality as t(m, n) order by n
    on conflict (wa_message_id) do nothing;

    update public.conversations
       set last_message_at = greatest(last_message_at, v_at),
           last_inbound_at = greatest(last_inbound_at, v_in),
           last_preview = case when v_new or last_preview is null or v_at > last_message_at then left(v_last ->> 'body', 140) else last_preview end,
           unread_count = case when v_new then (c ->> 'unread')::int else unread_count end
     where id = v_conv;
  end loop;
end $$;

/* ---------- Mensagem recebida ---------- */

-- Grava a mensagem e o que vem com ela (conversa, pedido de sair, situação) de uma vez: ou vale tudo ou nada,
-- e a repetição refaz tudo. false: a mensagem já estava gravada.
create function public.record_inbound_message(
  p_org uuid, p_conv uuid, p_kind text, p_body text, p_wa_id text, p_channel text, p_at timestamptz, p_opt_out boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_contact uuid;
begin
  insert into public.messages (organization_id, conversation_id, direction, kind, body, wa_message_id, status, channel, created_at)
  values (p_org, p_conv, 'in', p_kind, p_body, p_wa_id, 'received', p_channel, p_at)
  on conflict (wa_message_id) do nothing;
  if not found then return false; end if;

  update public.conversations
     set last_message_at = p_at, last_inbound_at = p_at, last_preview = left(p_body, 140), unread_count = unread_count + 1
   where id = p_conv and organization_id = p_org
  returning contact_id into v_contact;

  if p_opt_out then
    update public.contacts set opt_out = true where id = v_contact and not opt_out;
  end if;
  -- Contato novo ou inativo que escreve passa a "Em atendimento".
  update public.contacts set status = 'em_atendimento' where id = v_contact and status in ('novo', 'inativo');
  return true;
end $$;
revoke execute on function public.record_inbound_message(uuid, uuid, text, text, text, text, timestamptz, boolean)
  from public, anon, authenticated;
grant execute on function public.record_inbound_message(uuid, uuid, text, text, text, text, timestamptz, boolean) to service_role;
