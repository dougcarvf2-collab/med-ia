# Análise das etapas desenvolvidas (21/12/2026)

Comparação do que está no ar (https://med-ia-neon.vercel.app) com os requisitos de `02-requisitos-mvp.md`, o protótipo e o Design System.

## Situação por requisito
| Requisito | Situação | Observação |
|---|---|---|
| Login e recuperação de senha | ✅ Feito | Convites do painel do Supabase também funcionam (sessão no fragmento do link). |
| Organizações e usuários | ✅ Feito | Super Admin cria clínica e convida o responsável; papéis owner, admin, atendente; limite Start 2 / Professional 5 (o 5 é suposição). |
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
1. **E-mail do Supabase:** o envio padrão tem limite baixo por hora. Antes de convidar clínicas reais, configurar SMTP próprio (Authentication › SMTP).
2. **Teste de isolamento em produção** ainda não executado no Supabase real.
3. **Excluir contato** não pede confirmação (um clique apaga, para owner/admin).
4. **Etiquetas:** não há tela para renomear ou apagar etiquetas da clínica (o banco já permite para owner/admin).
5. **Sem CI:** testes rodam só manualmente. Sugestão: GitHub Actions com typecheck, testes e build a cada envio.
6. **Login sem limite de tentativas próprio** (só o do Supabase).
7. **Orçamento:** IA no MVP sem etapa de pagamento nem custo mensal de tokens.

## Próximo passo sugerido
Aprovar as Etapas 04 e 05, resolver os itens 1 a 3 acima (pequenos) e então iniciar a Etapa 06 (WhatsApp e atendimento).
