# MED.IA — Contexto do projeto

**O que é:** plataforma SaaS modular de atendimento, CRM, agenda e IA administrativa.
**Produto 1 (MVP):** MED.IA Medical, para médicos e clínicas.
**Produto 2 (depois):** MED.IA SDR, comercial e multissegmento, sobre a mesma infraestrutura.

## Problemas que resolve
Informações espalhadas em conversas de WhatsApp; contatos sem acompanhamento; atendimento desorganizado; nenhum histórico centralizado; tarefas administrativas repetitivas; agendamentos difíceis de acompanhar.

## Usuários
- **Secretária / recepção:** responde conversas, agenda, confirma horários. Uso intenso, várias conversas ao mesmo tempo.
- **Médico:** acompanha agenda, indicadores e contatos; configura horários e mensagens institucionais.
- **Super Admin (equipe central):** cria, suspende e administra contas; mantém os modelos de automação.

## Decisões já tomadas
- Monólito modular em Next.js + TypeScript, PostgreSQL, Supabase Auth/Storage, WhatsApp Cloud API, Cloudflare.
- Plano Start primeiro; arquitetura pronta para o Professional e para o MED.IA SDR.
- Automações por modelos prontos, administrados pela equipe central; o médico só configura horários, contatos e mensagens aprovadas.
- Código, repositório, domínio, hospedagem e contas de integração pertencem ao dono do produto.

## Decisões pendentes (bloqueiam partes do plano)
1. ~~SDR IA dentro ou fora do MVP.~~ **Decidido em 19/12: entra no MVP.** Pendente: refazer o orçamento (hoje R$ 6.000 sem etapa de IA) e incluir o custo de tokens do modelo nos custos mensais.
2. **Nome comercial:** MED.IA ou Medical Connect.
3. **Número de WhatsApp por médico** (recomendação: um número oficial por conta).
4. **Cobrança do WhatsApp:** franquia por faixa ou repasse do custo real da Meta.
5. **Preços** (R$ 297 / R$ 497, implantação R$ 490 / R$ 990) ainda a validar com médicos.

## Artefatos de design
- Design System MED.IA: https://claude.ai/artifact/NkAWfAo7pXMJU8gpUrLCPg
- Protótipo navegável v1: https://claude.ai/artifact/8yhoJ2hqnBG4B75SUGc3Ax
