-- Dados FICTÍCIOS de demonstração para a "Clínica Exemplo" (visualizar CRM, Atendimento, Agenda e Quadro).
-- Telefones de demonstração começam com 5581990000: para remover TUDO o que foi criado aqui,
--   delete from public.contacts where organization_id = :org and phone like '5581990000%';
--   delete from public.tags where organization_id = :org and name in ('Primeira consulta','Convênio','Particular','Retorno','Indicação','Prioridade');
-- (conversas, mensagens, etiquetas dos contatos e horários saem junto, em cascata).
-- Só conteúdo administrativo: nada de sintomas, diagnóstico ou prescrição.
do $$
declare
  org uuid := 'd235edff-eb73-4f18-8e8f-eaedefd532cf';
  team uuid[];
  d date := (now() at time zone 'America/Sao_Paulo')::date;
  c record;
  conv uuid;
  i int := 0;
  t0 timestamptz;
begin
  if exists (select 1 from public.contacts where organization_id = org and phone like '5581990000%') then
    raise notice 'demo já existe, nada feito';
    return;
  end if;
  select array_agg(user_id order by created_at) into team from public.memberships where organization_id = org;

  insert into public.tags (organization_id, name, color) values
    (org, 'Primeira consulta', 'blue'), (org, 'Convênio', 'teal'), (org, 'Particular', 'green'),
    (org, 'Retorno', 'amber'), (org, 'Indicação', 'gray'), (org, 'Prioridade', 'red')
  on conflict (organization_id, name) do nothing;

  create temp table demo (n int, name text, status public.contact_status, source text, tags text[], email text, notes text) on commit drop;
  insert into demo values
    (1,  'Mariana Costa',     'em_atendimento', 'whatsapp',  '{Primeira consulta,Convênio}', 'mariana.costa@exemplo.com', 'Prefere horários pela manhã.'),
    (2,  'Roberto Lima',      'novo',           'whatsapp',  '{Convênio}', null, null),
    (3,  'Juliana Ferreira',  'agendado',       'site',      '{Retorno}', 'juliana.f@exemplo.com', 'Pediu lembrete um dia antes.'),
    (4,  'Paulo Andrade',     'novo',           'whatsapp',  '{Convênio}', null, 'Perguntou sobre convênios aceitos.'),
    (5,  'Carla Mendes',      'paciente',       'indicacao', '{Retorno,Particular}', 'carla.mendes@exemplo.com', null),
    (6,  'Tiago Rocha',       'agendado',       'whatsapp',  '{Primeira consulta}', null, null),
    (7,  'Lúcia Prado',       'paciente',       'indicacao', '{Retorno,Convênio}', null, 'Indicada pela Carla Mendes.'),
    (8,  'André Viana',       'em_atendimento', 'site',      '{Primeira consulta,Particular}', 'andre.viana@exemplo.com', null),
    (9,  'Fernanda Alves',    'paciente',       'manual',    '{Retorno}', null, null),
    (10, 'Eduardo Pires',     'agendado',       'whatsapp',  '{Primeira consulta,Convênio}', null, 'Vai trazer a carteirinha do convênio.'),
    (11, 'Beatriz Nunes',     'inativo',        'site',      '{Particular}', null, 'Não respondeu às últimas mensagens.'),
    (12, 'Gustavo Moreira',   'novo',           'whatsapp',  '{}', null, null),
    (13, 'Helena Duarte',     'em_atendimento', 'whatsapp',  '{Prioridade,Convênio}', 'helena.d@exemplo.com', 'Precisa de declaração de comparecimento.'),
    (14, 'Ricardo Teixeira',  'agendado',       'indicacao', '{Retorno,Particular}', null, null),
    (15, 'Patrícia Gomes',    'paciente',       'manual',    '{Convênio}', null, null),
    (16, 'Marcelo Batista',   'novo',           'site',      '{Primeira consulta}', 'marcelo.b@exemplo.com', null),
    (17, 'Camila Ribeiro',    'em_atendimento', 'whatsapp',  '{Retorno}', null, 'Quer remarcar para a semana que vem.'),
    (18, 'Felipe Cardoso',    'paciente',       'indicacao', '{Particular}', null, null),
    (19, 'Larissa Martins',   'agendado',       'whatsapp',  '{Primeira consulta,Prioridade}', null, null),
    (20, 'Diego Carvalho',    'inativo',        'outro',     '{}', null, null),
    (21, 'Aline Santos',      'novo',           'whatsapp',  '{Indicação}', null, 'Chegou por indicação do Felipe.'),
    (22, 'Bruno Oliveira',    'paciente',       'manual',    '{Retorno,Convênio}', 'bruno.o@exemplo.com', null),
    (23, 'Sofia Azevedo',     'agendado',       'site',      '{Particular}', null, null),
    (24, 'Vinícius Freitas',  'em_atendimento', 'whatsapp',  '{Convênio}', null, null),
    (25, 'Renata Barros',     'paciente',       'indicacao', '{Retorno,Indicação}', null, null),
    (26, 'Otávio Pacheco',    'novo',           'site',      '{Primeira consulta,Particular}', null, null);

  insert into public.contacts (organization_id, name, phone, email, status, source, notes, created_by, created_at, updated_at)
  select org, name, '5581990000' || lpad(n::text, 3, '0'), email, status, source, notes, team[1],
         now() - (n * interval '9 hours'), now() - (n * interval '3 hours')
  from demo;

  insert into public.contact_tags (contact_id, tag_id, organization_id)
  select ct.id, t.id, org
  from demo dm
  join public.contacts ct on ct.organization_id = org and ct.phone = '5581990000' || lpad(dm.n::text, 3, '0')
  join public.tags t on t.organization_id = org and t.name = any (dm.tags);

  -- Conversas (atendimentos): conteúdo administrativo apenas.
  for c in
    select * from (values
      (1,  'open',   2, 2, now() - interval '2 minutes',  array['Olá! Gostaria de marcar uma primeira consulta.', 'Olá, Mariana! Temos horários na terça e na quinta. Você prefere manhã ou tarde?', 'Prefiro de manhã. Vocês atendem meu convênio?', 'Atendemos, sim. Pode me enviar o nome do convênio?', 'Pode ser na terça de manhã?']),
      (2,  'open',   0, 1, now() - interval '9 minutes',  array['Boa tarde, qual o endereço da clínica?']),
      (4,  'open',   0, 2, now() - interval '35 minutes', array['Oi, vocês aceitam convênio?', 'Queria saber o valor da consulta particular também.']),
      (12, 'open',   0, 1, now() - interval '1 hour',     array['Olá, como faço para agendar?']),
      (13, 'open',   3, 0, now() - interval '2 hours',    array['Bom dia! Preciso de uma declaração de comparecimento da consulta de ontem.', 'Bom dia, Helena! Vamos preparar e enviar até o fim do dia.', 'Obrigada!']),
      (17, 'open',   4, 1, now() - interval '3 hours',    array['Oi, preciso remarcar meu retorno.', 'Claro, Camila. Qual dia fica melhor para você?', 'Pode ser na semana que vem, qualquer tarde.']),
      (24, 'open',   2, 0, now() - interval '5 hours',    array['Qual o horário de funcionamento de vocês?', 'Atendemos de segunda a sexta, das 8h às 18h.', 'Perfeito, obrigado.']),
      (8,  'open',   3, 0, now() - interval '30 hours',   array['Vocês têm estacionamento?', 'Temos convênio com o estacionamento ao lado.', 'Ótimo, obrigado!']),
      (3,  'closed', 2, 0, now() - interval '1 day',      array['Queria confirmar meu horário de quinta.', 'Confirmado, Juliana! Até quinta.', 'Obrigada!']),
      (6,  'closed', 4, 0, now() - interval '2 days',     array['Consegui o horário de primeira consulta?', 'Sim, Tiago! Ficou para quarta às 10h.']),
      (10, 'closed', 2, 0, now() - interval '3 days',     array['Preciso levar algum documento?', 'Traga um documento com foto e a carteirinha do convênio.', 'Combinado!'])
    ) v(n, st, who, unread, last_at, msgs)
  loop
    select id into conv from public.contacts where organization_id = org and phone = '5581990000' || lpad(c.n::text, 3, '0');
    t0 := c.last_at - (array_length(c.msgs, 1) - 1) * interval '3 minutes';
    insert into public.conversations (organization_id, contact_id, status, assignee_id, last_message_at, last_inbound_at, last_preview, unread_count, created_at)
    values (org, conv, c.st::public.conversation_status, case when c.who > 0 then team[least(c.who, array_length(team, 1))] end,
            c.last_at, c.last_at, c.msgs[array_length(c.msgs, 1)], c.unread, t0)
    returning id into conv;
    for i in 1 .. array_length(c.msgs, 1) loop
      -- mensagens alternam paciente/equipe quando há resposta; a última é sempre do contato nas abertas
      insert into public.messages (organization_id, conversation_id, direction, kind, body, status, sender_id, created_at)
      values (org, conv,
              case when array_length(c.msgs, 1) = 1 or i % 2 = 1 or (c.st = 'open' and i = array_length(c.msgs, 1)) then 'in' else 'out' end,
              'text', c.msgs[i],
              case when array_length(c.msgs, 1) = 1 or i % 2 = 1 or (c.st = 'open' and i = array_length(c.msgs, 1)) then 'received' else 'read' end,
              case when not (array_length(c.msgs, 1) = 1 or i % 2 = 1 or (c.st = 'open' and i = array_length(c.msgs, 1))) then team[least(greatest(c.who, 1), array_length(team, 1))] end,
              t0 + (i - 1) * interval '3 minutes');
    end loop;
    if c.st = 'closed' then
      insert into public.messages (organization_id, conversation_id, direction, kind, body, status, created_at)
      values (org, conv, 'system', 'event', 'Conversa concluída', 'sent', c.last_at + interval '1 minute');
    end if;
  end loop;

  -- Agenda: semana passada, esta e a próxima, em horário de Brasília.
  insert into public.appointments (organization_id, contact_id, professional_id, starts_at, duration_min, kind, status, notes, created_by)
  select org, ct.id, team[1 + (v.n % least(2, array_length(team, 1)))],
         ((d + v.dd) + v.hh::time) at time zone 'America/Sao_Paulo', v.dur, v.kind,
         (case
            when d + v.dd < d then (case when v.n in (11, 20) then 'faltou' else 'concluido' end)
            else v.st end)::public.appointment_status,
         v.note, team[1]
  from (values
    (9,  -6, '08:00', 30, 'retorno',           'confirmado', null),
    (5,  -5, '09:30', 30, 'retorno',           'confirmado', null),
    (11, -5, '14:00', 45, 'primeira_consulta', 'agendado',   null),
    (15, -4, '10:00', 30, 'consulta',          'confirmado', null),
    (18, -3, '15:30', 30, 'consulta',          'confirmado', null),
    (20, -3, '16:00', 30, 'avaliacao',         'agendado',   null),
    (22, -1, '11:00', 30, 'retorno',           'confirmado', null),
    (7,   0, '08:30', 30, 'retorno',           'concluido',  null),
    (25,  0, '10:00', 30, 'retorno',           'concluido',  null),
    (13,  0, '11:30', 30, 'consulta',          'faltou',     null),
    (5,   0, '14:00', 30, 'retorno',           'confirmado', null),
    (6,   0, '14:30', 45, 'primeira_consulta', 'agendado',   'Trazer documento com foto.'),
    (15,  0, '15:30', 30, 'consulta',          'confirmado', null),
    (16,  0, '16:00', 45, 'primeira_consulta', 'agendado',   null),
    (14,  1, '09:00', 30, 'retorno',           'confirmado', null),
    (1,   1, '10:30', 45, 'primeira_consulta', 'agendado',   'Convênio: confirmar carteirinha.'),
    (19,  1, '14:00', 45, 'primeira_consulta', 'confirmado', null),
    (3,   2, '08:30', 30, 'retorno',           'confirmado', 'Lembrete enviado.'),
    (10,  2, '10:00', 45, 'primeira_consulta', 'agendado',   'Vai trazer a carteirinha do convênio.'),
    (23,  2, '15:00', 30, 'consulta',          'agendado',   null),
    (6,   3, '10:00', 45, 'primeira_consulta', 'confirmado', null),
    (22,  3, '11:00', 30, 'retorno',           'agendado',   null),
    (17,  3, '16:30', 30, 'retorno',           'cancelado',  'Remarcar para a semana que vem.'),
    (9,   4, '09:00', 30, 'retorno',           'agendado',   null),
    (18,  4, '13:30', 30, 'consulta',          'agendado',   null),
    (8,   7, '09:00', 45, 'primeira_consulta', 'agendado',   null),
    (17,  8, '15:00', 30, 'retorno',           'agendado',   null),
    (21,  9, '10:30', 45, 'primeira_consulta', 'agendado',   null),
    (14, 10, '11:00', 30, 'retorno',           'agendado',   null)
  ) v(n, dd, hh, dur, kind, st, note)
  join public.contacts ct on ct.organization_id = org and ct.phone = '5581990000' || lpad(v.n::text, 3, '0');
end $$;
