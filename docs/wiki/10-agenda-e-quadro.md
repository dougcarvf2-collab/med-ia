# Agenda e quadro de contatos (21/12/2026)

Pedido do dono do produto: ver o sistema com dados, a agenda e um quadro kanban com filtros por etiqueta.

## Agenda (`/agenda`)
- Visão **Dia** (lista por horário, com situação editável) e **Semana** (segunda a domingo). Navegação anterior, hoje e próximo.
- Indicadores: horários, confirmados, aguardando confirmação e faltas (cancelados não contam).
- **Novo horário** (`/agenda/novo`): contato, data, hora, tipo (primeira consulta, consulta, retorno, avaliação, outro), duração, profissional e observação administrativa. Também pelo botão "Agendar" na ficha do contato.
- Regras automáticas: ao marcar, contato "Novo" ou "Em atendimento" vira "Agendado"; horário "Concluído" torna o contato "Paciente".
- Fuso: America/Sao_Paulo (UTC-3).
- Banco: `supabase/migrations/0005_agenda.sql` (tabela `appointments`, RLS por clínica, profissional precisa ser da equipe, só owner/admin apagam). Teste: `supabase/tests/agenda.sql`.
- **Editar e remarcar** (`/agenda/[id]`): botão Editar em cada horário. Mudar o dia ou a hora volta a situação para "Aguardando confirmação", vale outro lembrete e, se a automação "Horário marcado" estiver ligada, avisa a data nova.
- **Horários de atendimento** (`/agenda/horarios`, responsável e administrador): até dois períodos por dia para cada pessoa da equipe. Sem nada preenchido, não há limite.
- **Horário duplicado:** o mesmo profissional ou o mesmo contato não pode ter dois horários que se cruzam; a tela sugere os livres do dia. **Encaixe** libera. Cancelado e faltou não ocupam. Banco: `supabase/migrations/0015_horarios.sql`; teste: `supabase/tests/horarios.sql`.
- **Filtro por profissional** e aviso "Lembrete enviado" ou "Pediu para remarcar" em cada horário. O lembrete é ligado em Automações.
- Ainda não tem: lembrete por e-mail (depende de domínio próprio e serviço de envio).

## Quadro de contatos (`/contatos/quadro`)
- Colunas por situação (Novo, Em atendimento, Agendado, Paciente, Inativo). Arraste o cartão no computador ou use "Mover para" no celular; a mudança grava no histórico do contato.
- Filtros: etiqueta (chips), busca por nome ou telefone e origem. Mostra os 300 contatos mais recentes que atendem aos filtros.
- Item **Quadro** no menu lateral e botão Lista | Quadro no topo de Contatos.

## Dados de demonstração
`supabase/seed/demo_clinica_exemplo.sql` (fictícios, só administrativos): 26 contatos, 6 etiquetas, 11 conversas e 29 horários na Clínica Exemplo. Telefones começam com `5581990000`; o próprio arquivo traz o comando para remover tudo.
As conversas de demonstração não têm WhatsApp real: responder por elas mostra erro de envio até conectar um número.
