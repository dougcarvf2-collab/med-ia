-- Apaga só os dados de exemplo da "Clínica Exemplo" (demo_clinica_exemplo.sql e demo_campanhas.sql).
-- Conversas, mensagens e compromissos saem junto com o contato. Nada criado depois da conexão do WhatsApp é tocado.
delete from public.campaigns
 where organization_id = 'd235edff-eb73-4f18-8e8f-eaedefd532cf' and template_name like 'demo\_%';
delete from public.contacts
 where organization_id = 'd235edff-eb73-4f18-8e8f-eaedefd532cf' and phone like '5581990000%'
   and created_at < '2026-12-24 01:28:00+00';
delete from public.tags t
 where t.organization_id = 'd235edff-eb73-4f18-8e8f-eaedefd532cf'
   and t.name in ('Primeira consulta', 'Convênio', 'Particular', 'Retorno', 'Indicação', 'Prioridade')
   and t.created_at < '2026-12-24 01:28:00+00'
   and not exists (select 1 from public.contact_tags ct where ct.tag_id = t.id);
