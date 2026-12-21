# Processo da Fase 1 — descoberta, design e arquitetura

A Fase 1 junta as Etapas 01, 02 e 03 do roadmap e corresponde à primeira parcela (10%, R$ 600). Ela termina com tudo aprovado para começar a fundação — **sem código de produção**.

## Objetivo
Sair com: requisitos priorizados, Design System, protótipo validado por usuários reais e arquitetura aprovada.

## Passo a passo

| # | Passo | Quem | Entrega | Critério de aceite | Status |
|---|---|---|---|---|---|
| 1 | Resolver decisões pendentes (IA no MVP, nome, número de WhatsApp, cobrança) | Dono do produto | Decisões registradas em `MED_IA_PROJECT_CONTEXT.md` | As 4 decisões têm resposta escrita | Pendente |
| 2 | Entrevistar 3 a 5 médicos/secretárias | Dono do produto | Notas das entrevistas | Dores e rotina confirmadas ou corrigidas | Pendente |
| 3 | Requisitos priorizados (essencial / importante / futuro) | Claude + dono | `02-requisitos-mvp.md` | Cada item essencial tem critério de aceite | Rascunho pronto |
| 4 | Design System v1 | Claude | Artefato Design System | Tokens, princípios e contraste nos dois temas | Entregue |
| 5 | Protótipo navegável v1 | Claude | Artefato Protótipo | Login, Visão geral, CRM, Atendimento, Agenda clicáveis | Entregue |
| 6 | Protótipo v2: telas restantes e estados | Claude | Atualização do protótipo | Cadastro e detalhe de contato, automações, configurações, admin, estados vazio/erro/carregando | Pendente |
| 7 | Validar o protótipo com usuários | Dono do produto | Lista de ajustes | Secretária consegue: achar conversa pendente, responder, agendar, etiquetar sem ajuda | Pendente |
| 8 | Auditoria do código existente (se houver) | Claude | Relatório de auditoria | Tecnologias, módulos, riscos de sobrescrita mapeados | Aguardando repositório |
| 9 | Aprovar arquitetura | Dono do produto | `MED_IA_ARCHITECTURE.md` marcado como aprovado | Pastas, entidades e multi-tenant aceitos | Proposta pronta |
| 10 | Fechar escopo e prazos da Fase 2 com o desenvolvedor | Dono do produto | Contrato/marcos | Escopo da Etapa 04 e data acordados | Pendente |

## Como validar o protótipo (passo 7)
Peça à pessoa, sem explicar a tela:
1. "Encontre a conversa que espera resposta há mais tempo."
2. "Responda e transfira para o médico."
3. "Agende a Mariana para terça de manhã."
4. "Ache todos os contatos com a etiqueta Convênio."
Anote onde a pessoa hesita ou erra. Cada hesitação vira um ajuste antes da Fase 2.

## Saída da Fase 1 (portão de aprovação)
- [ ] Decisões pendentes respondidas
- [ ] Requisitos aprovados
- [ ] Protótipo v2 validado com pelo menos 3 usuários
- [ ] Arquitetura aprovada
- [ ] Relatório de entrega da etapa preenchido (modelo no `CLAUDE.md`)

Só depois disso a Etapa 04 (fundação) é autorizada.
