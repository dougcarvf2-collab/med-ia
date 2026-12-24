-- MED.IA · Apagar conversa no Atendimento. Apaga só no MED.IA: o contato, o "SAIR" e o celular da clínica ficam como estão.

/* ---------- O que foi apagado não volta ---------- */

-- Guarda só um código da mensagem (nem texto, nem número): o celular reenvia as conversas quando o QR code é lido de novo
-- ou quando o WhatsApp Web ficou fechado.
create table public.removed_messages (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  id_hash bytea not null,
  primary key (organization_id, id_hash)
);
alter table public.removed_messages enable row level security;
revoke all on public.removed_messages from anon, authenticated;

create function public.message_removed(p_org uuid, p_wa_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.removed_messages r
                  where r.organization_id = p_org and r.id_hash = sha256(convert_to(p_wa_id, 'UTF8')))
$$;

-- Igual à 0016, sem as mensagens apagadas.
create or replace function public.import_whatsapp_chats(p_org uuid, p_chats jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare c jsonb; v_contact uuid; v_conv uuid; v_new boolean; v_last jsonb; v_at timestamptz; v_in timestamptz;
begin
  -- Uma importação por vez; também barra a clínica que desconectou no meio do caminho.
  perform 1 from public.whatsapp_web_connections
   where organization_id = p_org and mode = 'servidor' and phone is not null for no key update;
  if not found then return; end if;

  for c in select x from jsonb_array_elements(p_chats) x loop
    -- Sem o que a equipe apagou. Não sobrou nada: a conversa não volta.
    c := jsonb_set(c, '{messages}', (
      select coalesce(jsonb_agg(m order by n), '[]') from jsonb_array_elements(c -> 'messages') with ordinality t(m, n)
       where not public.message_removed(p_org, m ->> 'id')));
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

/* ---------- A pessoa continua conhecida ---------- */

alter table public.contacts
  add column conversation_deleted_at timestamptz,
  add column assistant_stopped boolean not null default false;

-- Quem a clínica já conhece, pela agenda do celular ou por uma conversa apagada: não é "primeiro contato"
-- para as automações nem para a assistente.
create or replace function public.from_phone_book(p_contact uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.contact_events e
                  where e.contact_id = p_contact and e.kind = 'created' and e.meta ->> 'source' = 'agenda')
      or exists (select 1 from public.contacts c where c.id = p_contact and c.conversation_deleted_at is not null)
$$;

-- "Parar" a assistente vale para a pessoa: passa para a próxima conversa dela.
create function public.keep_assistant_stopped() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.contacts set assistant_stopped = false where id = new.contact_id and assistant_stopped;
  if found then
    insert into public.ai_conversations (conversation_id, organization_id, state, reason)
    values (new.id, new.organization_id, 'parada', 'equipe');
  end if;
  return null;
end $$;
create trigger conversations_assistant_stopped after insert on public.conversations
  for each row execute function public.keep_assistant_stopped();

/* ---------- Apagar ---------- */

-- 'ok', 'nao_encontrada' ou 'enviando' (uma mensagem está saindo agora: tente de novo em seguida).
create function public.delete_conversation(p_org uuid, p_conv uuid, p_actor uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_contact uuid; v_messages int;
begin
  select contact_id into v_contact from public.conversations where id = p_conv and organization_id = p_org for update;
  if not found then return 'nao_encontrada'; end if;
  -- Trava o que está na fila, para nada sair no meio do caminho.
  perform 1 from public.messages where conversation_id = p_conv and status = 'queued' for update;
  if exists (select 1 from public.messages where conversation_id = p_conv and status = 'queued'
              and claimed_at > now() - interval '3 minutes') then
    return 'enviando';
  end if;

  insert into public.removed_messages (organization_id, id_hash)
    select p_org, sha256(convert_to(m.wa_message_id, 'UTF8')) from public.messages m
     where m.conversation_id = p_conv and m.wa_message_id is not null
  on conflict do nothing;
  -- Sem isto, a campanha mandaria outra mensagem para a mesma pessoa.
  update public.campaign_recipients r set status = 'ignorada', error = 'Conversa apagada antes do envio', processed_at = now()
    from public.messages m where m.id = r.message_id and m.conversation_id = p_conv and r.status = 'pendente';
  update public.contacts set conversation_deleted_at = now(),
         assistant_stopped = assistant_stopped
           or exists (select 1 from public.ai_conversations a where a.conversation_id = p_conv and a.reason = 'equipe')
   where id = v_contact;

  select count(*) into v_messages from public.messages where conversation_id = p_conv;
  delete from public.ai_questions where conversation_id = p_conv;
  delete from public.conversations where id = p_conv;
  insert into public.audit_logs (organization_id, actor_id, action, entity, entity_id, meta)
    values (p_org, p_actor, 'conversation.deleted', 'conversation', p_conv::text,
            jsonb_build_object('contact_id', v_contact, 'messages', v_messages));
  return 'ok';
end $$;

revoke execute on function public.message_removed(uuid, text), public.keep_assistant_stopped(),
  public.delete_conversation(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.message_removed(uuid, text), public.delete_conversation(uuid, uuid, uuid) to service_role;
