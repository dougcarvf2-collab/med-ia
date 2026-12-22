-- Campanhas FICTÍCIAS de demonstração para a "Clínica Exemplo". Rode depois de demo_clinica_exemplo.sql.
-- Remover: delete from public.campaigns where organization_id = :org and template_name like 'demo_%';
--          (as conversas de campanha somem junto com os contatos de demonstração)
do $$
declare
  org uuid := 'd235edff-eb73-4f18-8e8f-eaedefd532cf';
  owner uuid;
  camp uuid;
  r record;
  conv uuid;
  msg bigint;
  body text := 'Olá, {{1}}! Aqui é da Clínica Exemplo. Está na hora de agendar o seu retorno. Responda esta mensagem para escolher um horário. Para não receber mais avisos, responda SAIR.';
  t timestamptz := now() - interval '2 days' + interval '3 hours';
begin
  if exists (select 1 from public.campaigns where organization_id = org and template_name like 'demo_%') then
    raise notice 'campanhas de demo já existem, nada feito';
    return;
  end if;
  select user_id into owner from public.memberships where organization_id = org and role = 'owner' limit 1;

  -- 1) Concluída: pacientes, lembrete de retorno
  insert into public.campaigns (organization_id, name, template_name, template_lang, body_preview, uses_name, audience, status,
                                scheduled_at, started_at, finished_at, created_by, created_at)
  values (org, 'Lembrete de retorno de dezembro', 'demo_lembrete_retorno', 'pt_BR', body, true,
          '{"statuses":["paciente"]}', 'concluida', t, t, t + interval '2 minutes', owner, t - interval '1 day')
  returning id into camp;

  for r in
    select ct.id, ct.name, v.st, v.err
    from (values ('005', 'read', null), ('007', 'read', null), ('009', 'delivered', null), ('015', 'sent', null),
                 ('018', null, '131026 Número sem WhatsApp'), ('022', 'read', null), ('025', 'delivered', null)) v(n, st, err)
    join public.contacts ct on ct.organization_id = org and ct.phone = '5581990000' || v.n
  loop
    if r.err is not null then
      insert into public.campaign_recipients (organization_id, campaign_id, contact_id, status, error, processed_at)
      values (org, camp, r.id, 'falhou', r.err, t + interval '1 minute');
      continue;
    end if;
    insert into public.conversations (organization_id, contact_id, status, last_message_at, last_preview, created_at)
    values (org, r.id, 'closed', t, left(replace(body, '{{1}}', split_part(r.name, ' ', 1)), 140), t)
    returning id into conv;
    insert into public.messages (organization_id, conversation_id, direction, kind, body, status, wa_message_id, created_at)
    values (org, conv, 'out', 'text', replace(body, '{{1}}', split_part(r.name, ' ', 1)), r.st, 'demo.campanha.' || r.id, t)
    returning id into msg;
    insert into public.campaign_recipients (organization_id, campaign_id, contact_id, status, message_id, processed_at)
    values (org, camp, r.id, 'enviada', msg, t + interval '1 minute');
  end loop;
  update public.campaigns set total = 7, sent = 6, failed = 1, skipped = 0 where id = camp;

  -- 2) Agendada: recesso de fim de ano, para todos
  insert into public.campaigns (organization_id, name, template_name, template_lang, body_preview, uses_name, audience, status, scheduled_at, created_by)
  values (org, 'Aviso de recesso de fim de ano', 'demo_aviso_recesso', 'pt_BR',
          'Olá, {{1}}! A Clínica Exemplo estará em recesso de 31/12 a 02/01. Voltamos a atender em 05/01. Para não receber mais avisos, responda SAIR.',
          true, '{}', 'agendada',
          ((date '2026-12-28') + time '09:00') at time zone 'America/Sao_Paulo', owner);

  -- 3) Rascunho: boas-vindas a novos contatos com etiqueta Primeira consulta
  insert into public.campaigns (organization_id, name, template_name, template_lang, body_preview, uses_name, audience, status, created_by)
  select org, 'Boas-vindas a novos contatos', 'demo_boas_vindas', 'pt_BR',
         'Olá, {{1}}! Obrigado pelo contato com a Clínica Exemplo. Quer que a gente reserve um horário para a sua primeira consulta? Para não receber mais avisos, responda SAIR.',
         true, jsonb_build_object('statuses', jsonb_build_array('novo'), 'tagIds', jsonb_build_array(t.id)), 'rascunho', owner
  from public.tags t where t.organization_id = org and t.name = 'Primeira consulta';

  -- Um contato que pediu para não receber
  update public.contacts set opt_out = true where organization_id = org and phone = '5581990000011';
end $$;
