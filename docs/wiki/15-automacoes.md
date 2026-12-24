# Automações: mensagens automáticas sem IA (24/12/2026)

Página **Automações** (`/automacoes`), para responsável, Administrador e Alpha, em todos os planos. Tudo nasce desligado.

## Gatilhos
| Gatilho | Quando age |
|---|---|
| Horário da agenda | Marcado, cancelado, faltou ou concluído. Espera 1 minuto e confere se continua assim |
| Situação do contato | O contato entra na situação escolhida, pela equipe ou pelo sistema (quem é Novo e escreve passa para Em atendimento; horário marcado, Agendado; concluído, Paciente). Espera 1 minuto e confere; uma vez por dia por pessoa |
| Etiqueta | Ganhou a etiqueta (MED.IA ou WhatsApp) depois de a automação ser ligada; uma vez por pessoa |
| Falta de resposta | A última mensagem é da clínica e passaram as horas escolhidas (1 a 168). Não vale para quem tem horário marcado |
| Palavra | A pessoa escreve uma das palavras ou frases |
| Primeira mensagem | Quem nunca falou com a clínica, ou toda conversa depois de 12 horas |

Ações: mandar mensagem com `{nome}`, `{clinica}` e, na agenda, `{dia}` e `{hora}`; pôr etiqueta; mudar a situação; passar a conversa para alguém.

**Lembrete da véspera:** para horários aguardando confirmação. A resposta 1 confirma na agenda; 2 avisa que a equipe vai remarcar, e a agenda mostra "Pediu para remarcar".

## Limites
- O que a clínica inicia sai das 8h às 20h, com cerca de 1 minuto entre mensagens e até 100 em 24 horas. Resposta a palavra e primeira mensagem sai na hora.
- Quem pediu SAIR não recebe mensagem. Se a equipe escreveu na última hora, palavra e primeira mensagem não respondem.
- Mudança feita por uma automação não dispara o gatilho de situação de outra. Até 20 automações por clínica.
- Só pelo WhatsApp Web (servidor ou extensão). Textos só administrativos.

## Onde fica
- Banco: `supabase/migrations/0014_automacoes.sql`; a função `run_automations` roda a cada troca com o WhatsApp (`src/modules/whatsapp/web-sync.ts`). Teste: `supabase/tests/automacoes.sql`.
- Código: `src/modules/automacoes` e `src/app/(app)/automacoes`.
- `supabase/migrations/0015_horarios.sql` (expediente e horário duplicado) **não está aplicada**: faltam as telas da agenda.
