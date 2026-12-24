# Análise das etapas desenvolvidas (21/12/2026)

Comparação do que está no ar (https://med-ia-neon.vercel.app) com os requisitos de `02-requisitos-mvp.md`, o protótipo e o Design System.

## Situação por requisito
| Requisito | Situação | Observação |
|---|---|---|
| Login e recuperação de senha | ✅ Feito | Convites do painel do Supabase também funcionam (sessão no fragmento do link). |
| Organizações e usuários | ✅ Feito | Admin master cria a conta e convida o responsável; planos Start, Premium e Alpha; papéis Alpha, Responsável, Médico e Atendente (migração 0013). "Administrador" é o papel antigo, até ser classificado. |
| Permissões e isolamento | ✅ Feito | RLS em todas as tabelas. Teste `crm.sql` passou no PostgreSQL local; no Supabase de produção ainda não rodou (aprovação pendente). |
| Contatos (CRM) | ✅ Feito | Criar, editar, buscar por nome/telefone, filtrar por situação e etiqueta, histórico automático e anotações. |
| Painel | 🟡 Parcial | Indicadores de contatos prontos. "Pendentes" e "horários do dia" dependem das Etapas 06 e 08. |
| Super Admin | 🟡 Parcial | Criar, listar, suspender e reativar. Falta trocar plano e ver a equipe de cada clínica. |
| WhatsApp, caixa de entrada | ⏳ Etapa 06 | Aparece no menu como "Em breve". |
| Agenda e automações | ⏳ Etapa 08 | Aparece no menu como "Em breve". |
| SDR IA | ⏳ Etapa 07 | Entra no MVP; sem orçamento definido. |

## Design (aplicado nesta revisão)
Tokens, ícones e componentes do protótipo levados ao app real: menu lateral com ícones e seções, gaveta no celular, barra superior com plano, tela de login com painel da marca, cards de indicadores com números em JetBrains Mono, filtros em chips com contagem, tabela com avatar, ficha do contato com cabeçalho, linha do tempo do histórico, estados vazios com ícone e um botão primário por área.

**Do protótipo que ainda não está no app real:** página institucional antes do login (hoje "/" leva ao login) e personalização de cor e logo da clínica. Ficam para etapa própria, se aprovadas.

## Riscos e pendências encontrados
1. **E-mail do Supabase:** o envio padrão tem limite baixo por hora. Contornado em 21/12 com links de convite e de acesso gerados na tela; falta configurar SMTP próprio (Authentication › Emails › SMTP Settings) e ligar `AUTH_EMAIL_ENABLED`.
2. **Teste de isolamento em produção** ainda não executado no Supabase real.
3. **Excluir contato** não pede confirmação (um clique apaga, para owner/admin).
4. **Etiquetas:** não há tela para renomear ou apagar etiquetas da clínica (o banco já permite para owner/admin).
5. **Sem CI:** testes rodam só manualmente. Sugestão: GitHub Actions com typecheck, testes e build a cada envio.
6. **Login sem limite de tentativas próprio** (só o do Supabase).
7. **Orçamento:** IA no MVP sem etapa de pagamento nem custo mensal de tokens.

## Próximo passo sugerido
Aprovar as Etapas 04 e 05, resolver os itens 1 a 3 acima (pequenos) e então iniciar a Etapa 06 (WhatsApp e atendimento).

## Pendências do planejado (revisão de 21/12, após a Etapa 06)
- **Etapa 06:** implementada; falta app da Meta, variáveis na Vercel, cadastro do webhook e teste com número real. Mídia (fotos, áudios) não é baixada. Token do WhatsApp sem criptografia própria (avaliar Supabase Vault).
- **Etapa 07 — AI Engine / SDR IA:** não iniciada (no MVP; sem orçamento de tokens definido).
- **Etapa 08 — Automações e Agenda:** não iniciadas (inclui mensagens de modelo para fora da janela de 24h).
- **Etapa 10 — Testes, segurança e entrega:** não iniciada (CI, limite de tentativas de login, teste de isolamento no Supabase real).
- **Do protótipo, ainda fora do app:** cor e logo da clínica. (Página institucional feita em 21/12.)
- **Super Admin:** trocar plano da clínica e ver a equipe de cada clínica.
- **CRM:** confirmação ao excluir contato; tela para renomear e apagar etiquetas.
- **Configuração:** SMTP próprio; conferir no Supabase a Site URL, as Redirect URLs e o cadastro público desligado.
