-- MED.IA · WhatsApp pelo servidor: a conexão do WhatsApp Web fica num processo sempre ligado
-- (connector/), sem extensão nem navegador aberto. Usa a mesma fila e o mesmo registro da extensão.
-- A sessão dá acesso ao WhatsApp da clínica: fica criptografada, com a chave fora do banco,
-- e só a chave de serviço alcança estas colunas, tabela e funções.

alter table public.whatsapp_web_connections
  add column mode text not null default 'extensao' check (mode in ('extensao', 'servidor')),
  add column qr text,                       -- QR code do momento; apagado ao conectar
  add column qr_until timestamptz,          -- até quando vale gerar QR code para este pedido
  add column stop_requested_at timestamptz, -- pedido de desconectar: o conector encerra e apaga a linha
  add column lease_worker uuid,             -- trava: qual processo cuida deste número
  add column lease_until timestamptz;

alter table public.whatsapp_web_connections drop constraint whatsapp_web_connections_state_check;
alter table public.whatsapp_web_connections add constraint whatsapp_web_connections_state_check
  check (state in ('aguardando', 'conectado', 'desconectado', 'numero_diferente', 'numero_em_uso', 'encerrado', 'bloqueado'));

-- Apagar a conexão apaga a sessão junto.
create table public.whatsapp_session_data (
  organization_id uuid not null references public.whatsapp_web_connections (organization_id) on delete cascade,
  kind text not null,
  id text not null,    -- código (HMAC): o identificador original contém telefone
  data text not null,  -- AES-256-GCM
  updated_at timestamptz not null default now(),
  primary key (organization_id, kind, id)
);
alter table public.whatsapp_session_data enable row level security;
revoke all on public.whatsapp_session_data from anon, authenticated;

-- Renova a trava das conexões deste processo e assume as que ninguém está cuidando.
-- Uma conexão por número: duas com a mesma sessão derrubam o WhatsApp da clínica.
create function public.claim_whatsapp_sessions(p_worker uuid, p_limit int)
returns table (organization_id uuid, stop boolean, paired boolean, has_work boolean)
language sql security definer set search_path = '' as $$
  with pick as (
    select c.organization_id
      from public.whatsapp_web_connections c
      join public.organizations o on o.id = c.organization_id
     where c.mode = 'servidor'
       and (c.lease_worker = p_worker or c.lease_until is null or c.lease_until < now())
       and (c.stop_requested_at is not null
            or (o.status = 'active'
                and c.state not in ('encerrado', 'bloqueado', 'numero_em_uso')
                and (c.paired_at is not null or c.qr_until > now())))
     order by (c.lease_worker = p_worker) desc nulls last, c.created_at
     limit p_limit
     for update of c skip locked
  ), upd as (
    update public.whatsapp_web_connections c
       set lease_worker = p_worker, lease_until = now() + interval '60 seconds'
      from pick where c.organization_id = pick.organization_id
    returning c.organization_id, c.stop_requested_at, c.paired_at, c.last_campaign_at
  )
  select u.organization_id, u.stop_requested_at is not null, u.paired_at is not null,
         exists (select 1 from public.messages m
                  where m.organization_id = u.organization_id and m.channel = 'web'
                    and m.status = 'queued' and m.claimed_at is null)
         or (u.last_campaign_at < now() - interval '30 seconds'
             and exists (select 1 from public.campaigns g
                          where g.organization_id = u.organization_id and g.channel = 'web' and g.status = 'enviando'))
    from upd u;
$$;

create function public.release_whatsapp_sessions(p_worker uuid) returns void
language sql security definer set search_path = '' as $$
  update public.whatsapp_web_connections set lease_worker = null, lease_until = null where lease_worker = p_worker;
$$;

-- Só quem tem a trava escreve. Um processo antigo que ainda não morreu não estraga a sessão nova.
create function public.assert_whatsapp_lease(p_org uuid, p_worker uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.whatsapp_web_connections
   where organization_id = p_org and lease_worker = p_worker and lease_until > now()
     for no key update;
  if not found then raise exception 'lease_lost'; end if;
end $$;

create function public.load_whatsapp_session(p_org uuid, p_worker uuid, p_kind text, p_ids text[])
returns table (id text, data text)
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_whatsapp_lease(p_org, p_worker);
  return query select d.id, d.data from public.whatsapp_session_data d
    where d.organization_id = p_org and d.kind = p_kind and d.id = any (p_ids);
end $$;

-- p_items: [{"k": tipo, "i": id, "d": conteúdo criptografado ou null para apagar}]. Tudo ou nada.
create function public.save_whatsapp_session(p_org uuid, p_worker uuid, p_items jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_whatsapp_lease(p_org, p_worker);
  delete from public.whatsapp_session_data d using jsonb_to_recordset(p_items) as x(k text, i text, d text)
   where d.organization_id = p_org and d.kind = x.k and d.id = x.i and x.d is null;
  insert into public.whatsapp_session_data as s (organization_id, kind, id, data)
    select p_org, x.k, x.i, x.d from jsonb_to_recordset(p_items) as x(k text, i text, d text) where x.d is not null
  on conflict (organization_id, kind, id) do update set data = excluded.data, updated_at = now();
end $$;

create function public.set_whatsapp_qr(p_org uuid, p_worker uuid, p_qr text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_whatsapp_lease(p_org, p_worker);
  update public.whatsapp_web_connections set qr = p_qr, updated_at = now()
   where organization_id = p_org and paired_at is null;
end $$;

-- Fim da sessão. Sem motivo (a clínica pediu para desconectar): apaga a conexão.
-- Com motivo: apaga só a sessão e guarda a situação para a tela pedir nova leitura.
create function public.end_whatsapp_session(p_org uuid, p_worker uuid, p_state text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.assert_whatsapp_lease(p_org, p_worker);
  if p_state is null then
    delete from public.whatsapp_web_connections where organization_id = p_org;
    return;
  end if;
  delete from public.whatsapp_session_data where organization_id = p_org;
  update public.whatsapp_web_connections
     set state = p_state, qr = null, qr_until = null, lease_worker = null, lease_until = null, updated_at = now()
   where organization_id = p_org;
end $$;

revoke execute on function public.claim_whatsapp_sessions(uuid, int) from public, anon, authenticated;
revoke execute on function public.release_whatsapp_sessions(uuid) from public, anon, authenticated;
revoke execute on function public.assert_whatsapp_lease(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.load_whatsapp_session(uuid, uuid, text, text[]) from public, anon, authenticated;
revoke execute on function public.save_whatsapp_session(uuid, uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.set_whatsapp_qr(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.end_whatsapp_session(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.claim_whatsapp_sessions(uuid, int) to service_role;
grant execute on function public.release_whatsapp_sessions(uuid) to service_role;
grant execute on function public.load_whatsapp_session(uuid, uuid, text, text[]) to service_role;
grant execute on function public.save_whatsapp_session(uuid, uuid, jsonb) to service_role;
grant execute on function public.set_whatsapp_qr(uuid, uuid, text) to service_role;
grant execute on function public.end_whatsapp_session(uuid, uuid, text) to service_role;
