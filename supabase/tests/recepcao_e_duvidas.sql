-- Teste da recepção e dúvidas: quem é atendido, modo sugerir, perguntas sem resposta e resultado. Rode depois das migrações 0001 a 0012. Termina em ROLLBACK. Falha = "FALHOU: ...".
begin;

insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a-owner@teste.local'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b-owner@teste.local');
insert into public.organizations (id, name, plan) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Clinica A', 'premium'), ('bbbbbbbb-0000-0000-0000-000000000001', 'Clinica B', 'premium');
insert into public.memberships (organization_id, user_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('bbbbbbbb-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.ai_settings (organization_id, enabled, enabled_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', true, now() - interval '30 days');

create function pg_temp.person(p text, src text) returns uuid language plpgsql as $$
declare c uuid; v uuid;
begin
  insert into public.contacts (organization_id, name, phone, source) values ('aaaaaaaa-0000-0000-0000-000000000001', 'Pessoa', p, src) returning id into c;
  insert into public.conversations (organization_id, contact_id) values ('aaaaaaaa-0000-0000-0000-000000000001', c) returning id into v;
  return v;
end $$;
create function pg_temp.said(v uuid, d text, b text, ago interval) returns bigint language plpgsql as $$
declare m bigint;
begin
  insert into public.messages (organization_id, conversation_id, direction, body, channel, created_at)
  values ('aaaaaaaa-0000-0000-0000-000000000001', v, d, b, 'web', now() - ago) returning id into m;
  if d = 'in' then update public.conversations set last_inbound_at = greatest(last_inbound_at, now() - ago) where id = v; end if;
  return m;
end $$;
create function pg_temp.due(v uuid) returns boolean language sql as $$
  select exists (select 1 from public.ai_due('aaaaaaaa-0000-0000-0000-000000000001') where conversation_id = v) $$;

do $$
declare
  a constant uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; u constant uuid := '00000000-0000-0000-0000-0000000000a1';
  v uuid; w uuid; m bigint; g public.ai_suggestions; k boolean; r jsonb;
begin
  /* Quem é atendido */
  v := pg_temp.person('5581900000011', 'agenda');
  perform pg_temp.said(v, 'out', 'Até logo', interval '9 hours');
  m := pg_temp.said(v, 'in', 'Vocês aceitam o convênio X?', interval '1 minute');
  if not pg_temp.due(v) then raise exception 'FALHOU: quem já é contato ficou sem resposta'; end if;
  update public.ai_settings set audience = 'primeiro';
  if pg_temp.due(v) then raise exception 'FALHOU: atendeu contato antigo no modo primeiro contato'; end if;
  update public.ai_settings set audience = 'todos', resume_hours = 10;
  if pg_temp.due(v) then raise exception 'FALHOU: voltou antes do prazo'; end if;
  update public.ai_settings set resume_hours = 8;
  update public.conversations set assignee_id = u where id = v;
  if pg_temp.due(v) then raise exception 'FALHOU: falou por cima de quem acabou de assumir'; end if;
  update public.messages set created_at = now() - interval '9 hours' where conversation_id = v and direction = 'system';
  if not pg_temp.due(v) then raise exception 'FALHOU: responsável parado prendeu a conversa'; end if;

  /* Sugerir não envia */
  select known into k from public.claim_ai_conversations(a, 3) where conversation_id = v;
  if k is not true then raise exception 'FALHOU: não reconheceu quem já é contato'; end if;
  if exists (select 1 from public.claim_ai_conversations(a, 3)) then raise exception 'FALHOU: reservou duas vezes'; end if;
  if not public.finish_ai_reply(v, m, 'A equipe vai confirmar.', 'sem_informacao', 'Quer saber de convênio', null, 'Aceita o convênio X?') then
    raise exception 'FALHOU: não gravou a sugestão'; end if;
  select * into strict g from public.ai_suggestions where conversation_id = v and status = 'pendente';
  if exists (select 1 from public.messages where conversation_id = v and ai) or exists (select 1 from public.ai_sessions) then
    raise exception 'FALHOU: enviou sem aprovação'; end if;
  if pg_temp.due(v) then raise exception 'FALHOU: sugeriu de novo para a mesma mensagem'; end if;

  -- outra clínica não decide; aprovar com mudança envia uma vez
  if public.decide_ai_suggestion('bbbbbbbb-0000-0000-0000-000000000001', g.id, u, 'x') then raise exception 'FALHOU: outra clínica aprovou'; end if;
  if not public.decide_ai_suggestion(a, g.id, u, 'Aceitamos sim!') or public.decide_ai_suggestion(a, g.id, u, 'De novo') then
    raise exception 'FALHOU: aprovação'; end if;
  if (select count(*) from public.messages where conversation_id = v and ai and body = 'Aceitamos sim!' and status = 'queued' and sender_id = u) <> 1
     or (select status from public.ai_suggestions where id = g.id) <> 'editada'
     or (select reason from public.ai_sessions where conversation_id = v) <> 'sem_informacao' then raise exception 'FALHOU: envio da sugestão'; end if;

  /* Parou por um motivo: volta depois do prazo, do começo */
  update public.messages set created_at = now() - interval '2 minutes' where conversation_id = v and ai;
  m := pg_temp.said(v, 'in', 'E estacionamento?', interval '1 minute');
  if pg_temp.due(v) then raise exception 'FALHOU: continuou depois de passar para a equipe'; end if;
  update public.ai_conversations set updated_at = now() - interval '9 hours' where conversation_id = v;
  if not pg_temp.due(v) then raise exception 'FALHOU: não voltou depois do prazo'; end if;
  if (select replies from public.claim_ai_conversations(a, 3) where conversation_id = v) <> 0 then raise exception 'FALHOU: contagem do atendimento novo'; end if;
  if (select state || replies from public.ai_conversations where conversation_id = v) <> 'ativa0' then raise exception 'FALHOU: atendimento novo'; end if;
  perform public.finish_ai_reply(v, m, 'Temos sim.', null, null, null, null);

  /* Equipe responde por conta própria: a sugestão vence */
  perform pg_temp.said(v, 'out', 'Temos, no subsolo', interval '0');
  if exists (select 1 from public.ai_suggestions where conversation_id = v and status = 'pendente') then raise exception 'FALHOU: sugestão velha ficou'; end if;

  /* Parar vale para a pessoa, até ligar de novo */
  update public.messages set created_at = now() - interval '9 hours' where conversation_id = v and direction = 'out';
  update public.ai_conversations set state = 'parada', reason = 'equipe', updated_at = now() - interval '20 hours', handled_message_id = null where conversation_id = v;
  if pg_temp.due(v) then raise exception 'FALHOU: ignorou o Parar'; end if;

  /* Automático, pergunta repetida e responder a uma campanha */
  update public.ai_settings set mode = 'automatico', open_hour = 0, close_hour = 24, weekend = true;
  w := pg_temp.person('5581900000022', 'whatsapp');
  m := pg_temp.said(w, 'out', 'Campanha', interval '10 minutes');
  insert into public.campaigns (organization_id, name, template_name, body_preview) values (a, 'Teste', 'teste', 'Campanha');
  insert into public.campaign_recipients (campaign_id, organization_id, contact_id, message_id)
    select (select id from public.campaigns where organization_id = a), a, contact_id, m from public.conversations where id = w;
  m := pg_temp.said(w, 'in', 'aceita o CONVÊNIO x?', interval '1 minute');
  if pg_temp.due(w) then raise exception 'FALHOU: automático não esperou a equipe'; end if;
  update public.messages set created_at = now() - interval '4 minutes' where id = m;
  if not pg_temp.due(w) then raise exception 'FALHOU: quem respondeu à campanha ficou sem resposta'; end if;
  perform public.claim_ai_conversations(a, 3);
  if not public.finish_ai_reply(w, m, 'Oi', null, null, null, 'aceita o CONVÊNIO x?') then raise exception 'FALHOU: automático'; end if;
  if not exists (select 1 from public.messages where conversation_id = w and ai and sender_id is null) then raise exception 'FALHOU: automático não enviou'; end if;
  insert into public.messages (organization_id, conversation_id, direction, body, channel, created_at)
    select a, w, 'in', 'E cartão?', 'web', created_at - interval '1 second' from public.messages where conversation_id = w and ai returning id into m;
  update public.conversations set last_inbound_at = now() where id = w;
  update public.messages set created_at = created_at - interval '1 minute' where conversation_id = w and (ai or id = m);
  if not pg_temp.due(w) then raise exception 'FALHOU: ignorou quem escreveu no mesmo instante da resposta'; end if;
  if (select times from public.ai_questions where organization_id = a) <> 2 then raise exception 'FALHOU: pergunta repetida'; end if;

  /* Resultado */
  update public.ai_sessions set started_at = now() - interval '25 hours' where conversation_id = w;
  r := public.ai_report(a, 30);
  if r ->> 'done' <> '2' or r ->> 'alone' <> '1' or r -> 'reasons' ->> 'sem_informacao' <> '1' or r -> 'suggestions' ->> 'editada' <> '1' then
    raise exception 'FALHOU: resultado %', r; end if;
  if (public.ai_report('bbbbbbbb-0000-0000-0000-000000000001', 30) ->> 'sessions') <> '0' then raise exception 'FALHOU: resultado de outra clínica'; end if;

  /* Limite de perguntas */
  insert into public.ai_faq (organization_id, question, answer) select a, 'Pergunta ' || i, 'R' from generate_series(1, 60) i;
  begin insert into public.ai_faq (organization_id, question, answer) values (a, 'Mais uma', 'R');
    raise exception 'FALHOU: passou do limite de perguntas'; exception when raise_exception then if sqlerrm <> 'faq_limit' then raise; end if; end;
end $$;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
do $$ begin
  if not exists (select 1 from public.ai_suggestions) then raise exception 'FALHOU: equipe não vê a sugestão'; end if;
  begin perform 1 from public.ai_faq; raise exception 'FALHOU: leu perguntas direto'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.ai_sessions; raise exception 'FALHOU: leu atendimentos direto'; exception when insufficient_privilege then null; end;
  begin update public.ai_suggestions set body = 'x'; raise exception 'FALHOU: mudou a sugestão direto'; exception when insufficient_privilege then null; end;
  begin perform public.send_ai_message(gen_random_uuid(), 'x', null, null); raise exception 'FALHOU: escreveu como assistente'; exception when insufficient_privilege then null; end;
  begin perform public.decide_ai_suggestion(gen_random_uuid(), gen_random_uuid(), null, 'x'); raise exception 'FALHOU: decidiu direto'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
do $$ begin
  if exists (select 1 from public.ai_suggestions) then raise exception 'FALHOU: outra clínica viu a sugestão'; end if;
end $$;
reset role;
rollback;
\echo 'recepcao_e_duvidas.sql: ok'
