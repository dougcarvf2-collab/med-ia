# Etapa 05 · CRM

CRM de relacionamento administrativo. **Não é prontuário:** não há campo clínico, e as telas avisam para não registrar diagnóstico, exame ou prescrição.

## O que a equipe faz
| Tela | Endereço | Quem |
|---|---|---|
| Lista de contatos: busca por nome ou telefone, filtro por situação e por etiqueta, 25 por página | `/contatos` | Toda a equipe |
| Cadastro | `/contatos/novo` | Toda a equipe |
| Ficha: editar dados, mudar situação, etiquetas, anotações, histórico, abrir no WhatsApp | `/contatos/[id]` | Toda a equipe |
| Excluir contato | botão na ficha | Responsável e administrador |
| Indicadores no painel: total, novos em 7 dias, por situação | `/painel` | Toda a equipe |

Situações: Novo, Em atendimento, Agendado, Paciente, Inativo.
Telefone: aceita `(11) 99999-0000`, `11999990000` ou `+55 11 99999-0000`; é guardado como `5511999990000`. Um telefone só pode existir uma vez por clínica (é a chave que o WhatsApp vai usar na Etapa 06).

## Banco (`supabase/migrations/0002_crm.sql`)
- `contacts`, `tags`, `contact_tags`, `contact_events`, todas com `organization_id` e RLS.
- **Histórico automático por gatilho:** cadastro, mudança de situação, campos alterados e etiquetas entram sozinhos em `contact_events`, com autor e data. Pelo cliente só se grava anotação (`kind = 'note'`). Ninguém altera nem apaga o histórico.
- O cliente só atualiza as colunas editáveis; clínica, autor e datas não mudam.
- Gatilhos recusam ligar etiqueta ou evento de uma clínica a contato de outra.
- Exclusão de contato registra só o identificador em `audit_logs` (sem nome nem telefone). Fica guardado um código do número (`removed_contacts`), para a agenda do celular não recriar a pessoa. Ela só volta se escrever de novo ou se a equipe recadastrar.

## Código
- `src/modules/crm/schema.ts`: validação (zod), telefone, filtros.
- `src/modules/crm/queries.ts`: lista, ficha, indicadores.
- `src/modules/crm/actions.ts`: cadastrar, editar, situação, etiquetas, anotação, excluir.
- `src/modules/crm/ui/contact-fields.tsx` e páginas em `src/app/(app)/contatos/`.
- Permissões novas em `src/core/permissions.ts`: `crm:view`, `crm:edit`, `crm:delete`.

## Testes
- `npm test`: validação, telefone, filtros e permissões.
- `supabase/tests/crm.sql`: isolamento entre clínicas, permissões e histórico, direto no banco.
