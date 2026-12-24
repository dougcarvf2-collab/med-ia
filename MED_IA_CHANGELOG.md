# MED.IA — Changelog

## 2026-12-19 — Etapa 01/02/03 (descoberta e planejamento)
- Criada a estrutura inicial do repositório (só pastas e documentação; nenhum código de aplicação).
- Criados CLAUDE.md, MED_IA_PROJECT_CONTEXT.md, MED_IA_ARCHITECTURE.md, MED_IA_ROADMAP.md e a wiki em docs/wiki/.
- Criado o Design System MED.IA v1 (tokens, princípios, capa) e o protótipo navegável v1 (Login, Visão geral, CRM, Atendimento, Agenda) com dados fictícios.
- Testes: nenhum (não há código executável nesta etapa).

## 2026-12-19 — Etapa 04 (fundação) — escrita, aguardando aprovação
Autorizada pelo dono do produto. Escopo: só a fundação; nenhum recurso de etapas seguintes.

**Criados:** supabase/migrations/0001_foundation.sql, supabase/tests/isolation.sql, package.json, tsconfig.json, next.config.ts, .env.example, .gitignore, src/middleware.ts, src/infrastructure/supabase/{server,admin,middleware}.ts, src/core/{permissions,permissions.test,audit}.ts, src/core/auth/{session,actions}.ts, src/core/organizations/actions.ts, src/shared/ui/{form,shell,nav-link}.tsx, src/app/{layout,page,globals.css}, páginas login, recuperar-senha, definir-senha, sem-acesso, (app)/{painel,equipe,configuracoes}, admin, rota auth/callback, docs/wiki/06-fundacao-setup.md.
**Alterados:** MED_IA_ROADMAP.md, MED_IA_PROJECT_CONTEXT.md (IA entra no MVP).
**Preservado:** documentos e wiki da Fase 1; pastas de módulos futuros seguem vazias.

**Testes executados (reais):**
- Migração aplicada em PostgreSQL 16 local com papéis e auth.uid() simulados: sem erro.
- supabase/tests/isolation.sql: passou. Em dois testes de mutação (RLS aberta; auto-promoção a super admin) o teste falhou como deveria.
- Limite do plano Start (2 usuários), criação atômica da clínica e bloqueio de create_organization para usuário comum: verificados.
- 9 asserções de permissões no Node e verificação de tipos de permissions.ts.

**NÃO executados:** npm install, next build, typecheck do projeto inteiro, vitest, login e convites reais (exigem Supabase de verdade e e-mail), RLS no Supabase real (o ambiente simulado imita, mas não é o Supabase). O código TypeScript/React não foi compilado: pode haver erros de tipo ou de versão de pacote.
**Pendências:** SMTP próprio; rate limit de login; confirmar limite de usuários do Professional; revisar orçamento com IA no MVP.

## 2026-12-21 — Etapa 04 verificada e Etapa 05 (CRM) — aguardando aprovação
Pedido do dono do produto: "desenvolva a etapa 1 e 2 do CRM e publique". Lido como fundação (04) concluída e CRM (05).

**Etapa 04, correção:** tipos dos cookies em src/infrastructure/supabase/{server,middleware}.ts (o typecheck falhava).
**Etapa 05, criados:** supabase/migrations/0002_crm.sql, supabase/tests/crm.sql, src/modules/crm/{schema,schema.test,queries,actions}.ts, src/modules/crm/ui/contact-fields.tsx, src/app/(app)/contatos/{page,novo/page,[id]/page}.tsx, docs/wiki/07-crm.md.
**Alterados:** src/core/permissions.ts (+ crm:*), src/core/permissions.test.ts, src/app/(app)/layout.tsx (menu Contatos), src/app/(app)/painel/page.tsx (indicadores), src/shared/ui/nav-link.tsx (item ativo em subpáginas), src/app/globals.css (estilos do CRM), MED_IA_ROADMAP.md, docs/wiki/06-fundacao-setup.md.
**Preservado:** login, equipe, configurações, Super Admin e migração 0001 sem mudança de comportamento.

**Testes executados (reais):**
- npm install, npm run typecheck, npm test (13 testes) e next build: passaram.
- 0001 + 0002 aplicadas em PostgreSQL 16 local com papéis do Supabase simulados; isolation.sql e crm.sql passaram.
- Mutação: abrir a leitura de contatos entre clínicas e remover o gatilho de etiqueta entre clínicas fizeram crm.sql falhar, como deveria.
- Ponta a ponta das ações e consultas do CRM pela API PostgREST 12 com JWT de usuário (RLS ativo): cadastro, duplicado, busca por nome e telefone, filtros, etiquetas, edição, anotação, histórico, exclusão barrada para atendente e permitida ao dono, nada da outra clínica visível. 4 cenários passaram. (Teste descartável, não está no repositório.)

**NÃO executados:** login real, Supabase real, navegador.
**Pendências:** deploy depende do Supabase e da hospedagem do dono do produto; confirmação antes de excluir contato é só o botão (sem janela de confirmação).

## 2026-12-21 — Endereço do site automático
- Criado src/core/site-url.ts: links de convite e recuperação usam NEXT_PUBLIC_SITE_URL ou, sem ela (ou com localhost), o domínio em que o site foi acessado. Alterados src/core/auth/actions.ts e src/core/organizations/actions.ts.
- Testes: typecheck e 13 testes passaram.

## 2026-12-21 — Produção: Supabase (São Paulo) e Vercel
- Projeto Supabase criado; migrações 0001, 0002 e 0003 aplicadas. Deploy na Vercel concluído (https://med-ia-neon.vercel.app).
- Criada supabase/migrations/0003_hardening.sql: tira das funções de gatilho a permissão de execução pela API e restringe as funções de RLS a usuários logados (alertas do Security Advisor). crm.sql passou com a 0003 no PostgreSQL local.

## 2026-12-21 — Convites do painel do Supabase
- Convites e recuperações do Supabase chegam com a sessão no fragmento do link (#access_token), que o servidor não recebe. Criados src/infrastructure/supabase/browser.ts e src/core/auth/link-session.tsx; a tela de login grava a sessão e leva para "Criar senha". Alterado src/app/login/page.tsx.
- Testes: typecheck, 13 testes e build passaram. Fluxo com e-mail real não testado.

## 2026-12-21 — Design do protótipo aplicado ao app real + análise das etapas
- Pedido: "melhore o design de acordo com o que foi planejado e analise as etapas".
- Criados: src/shared/ui/{icons,auth-layout,shell-frame}.tsx, docs/wiki/08-analise-etapas.md.
- Alterados: globals.css (tokens e componentes do protótipo), layout raiz (JetBrains Mono), shell e nav-link (ícones, seções, gaveta no celular, "Em breve" para etapas futuras), form.tsx (variante secundária), telas de acesso, painel, contatos (lista, novo, ficha), equipe, configurações, Super Admin; queries.ts (+ recentContacts, contagem de inativos).
- Preservado: regras de negócio, ações e banco sem mudança.
- Testes: typecheck, 13 testes e build passaram. Telas renderizadas no Chrome (desktop e celular) com dados fictícios.

## 2026-12-21 — Etapas 04 e 05 aprovadas · Etapa 06 (WhatsApp e atendimento) implementada
Autorizada pelo dono do produto ("Etapa 4 e 5 estão aprovados pode implementar").

**Criados:** supabase/migrations/0004_whatsapp.sql, supabase/tests/whatsapp.sql, src/modules/whatsapp/{webhook,webhook.test,client,ingest}.ts, src/app/api/whatsapp/webhook/route.ts, src/modules/atendimento/{queries,actions}.ts, src/modules/atendimento/ui/{composer,auto-refresh,scroll-bottom}.tsx, src/app/(app)/atendimento/page.tsx, docs/wiki/09-whatsapp-atendimento.md.
**Alterados:** permissions.ts (inbox:*, whatsapp:manage), layout do app (menu Atendimento), painel (conversas pendentes/minhas), ficha do contato (Abrir conversa), configurações (conexão do WhatsApp), middleware (webhook público e fora do matcher), globals.css (caixa de entrada), icons.tsx (send), .env.example, MED_IA_ROADMAP.md. Telefone do contato passa a aceitar números internacionais (pacientes de fora do Brasil).
**Preservado:** CRM, equipe, login e Super Admin sem mudança de comportamento.

**Testes executados (reais):**
- npm test: 21 testes (8 novos: assinatura da Meta, leitura do webhook, janela de 24h, ordem dos status, celular com e sem o 9).
- whatsapp.sql, crm.sql e isolation.sql no PostgreSQL local: passaram. Mutação: liberar a coluna do token e desligar a checagem do responsável fizeram whatsapp.sql falhar, como deveria.
- Ponta a ponta pela API PostgREST com RLS e a Graph API simulada (7 cenários): verificação do webhook, assinatura inválida recusada, mensagem repetida ignorada, contato achado sem o 9, número novo e número desconhecido, envio com o token do servidor, status lida não volta para entregue, concluir/reabrir com registro, bloqueio fora das 24h. (Teste descartável, fora do repositório.)
- Typecheck e next build passaram. Telas renderizadas no Chrome com dados fictícios (desktop e celular).
- Migração 0004 aplicada no Supabase de produção.

**NÃO executados:** troca real de mensagens com a Meta (falta app da Meta e número conectado); whatsapp.sql no Supabase de produção.
**Pendências:** cadastrar app na Meta e variáveis na Vercel; token guardado sem criptografia própria (protegido por permissão de coluna) — avaliar Supabase Vault; mensagens de modelo (Etapa 08); mídia.

## 2026-12-21 — Correção: convite de usuários falhava
- Causa (log do Supabase Auth): `429 over_email_send_rate_limit`. O e-mail padrão do Supabase permite poucos envios por hora; a tela mostrava uma mensagem errada ("pode já pertencer a outra clínica").
- Correção: src/core/organizations/invite.ts. Se o e-mail não sai, o sistema gera o link de convite e mostra na tela com "Copiar link" e "Enviar pelo WhatsApp" (src/shared/ui/copy-link.tsx). Pessoa que já tem conta é adicionada direto. Vaga do plano conferida antes de criar o convite. Mensagens de erro específicas.
- Alterados: src/core/organizations/actions.ts (convidar membro e criar clínica), src/core/auth/actions.ts (FormState.link), src/shared/ui/form.tsx.
- Testes: 4 novos (25 no total), typecheck e build passaram.
- Solução definitiva para e-mail: SMTP próprio no Supabase (Authentication › Emails › SMTP Settings).

## 2026-12-21 — Correção: "Esqueci a senha" e convite sem link para criar senha
- Causa (log do Supabase Auth): pedidos de nova senha e convites recusados com `429 over_email_send_rate_limit`; o remetente é o e-mail padrão do Supabase, que tem limite de poucos envios por hora e não é para produção. A tela de recuperação dizia que o e-mail tinha sido enviado mesmo quando falhava.
- Convite (src/core/organizations/invite.ts): sem SMTP próprio, o sistema não tenta mais o e-mail e sempre gera o link para criar a senha, mostrado com "Copiar link" e "Enviar pelo WhatsApp". Conta convidada antes que nunca entrou recebe um novo link. Com `AUTH_EMAIL_ENABLED=true` (depois do SMTP) volta a enviar por e-mail, com o link como reserva.
- Equipe: botão "Gerar link de acesso" por pessoa (owner/admin, só para quem está abaixo na hierarquia da mesma clínica). Gera link de nova senha sem enviar e-mail; registrado em audit_logs sem o link.
- Recuperar senha (src/core/auth/actions.ts): se o envio falhar, avisa e orienta a pedir o link ao administrador; no sucesso, lembra do spam e do link do administrador.
- Alterados: src/core/organizations/{invite,invite.test,actions}.ts, src/core/auth/actions.ts, src/app/(app)/equipe/page.tsx, src/shared/ui/form.tsx (tamanho sm), src/app/globals.css, .env.example, docs/wiki/06-fundacao-setup.md, docs/wiki/08-analise-etapas.md.
- Testes: 29 unitários passaram (8 de convite/link), typecheck e next build passaram; tela Equipe renderizada no Chrome com dados fictícios. Não testado contra o Supabase real antes do deploy.
- Pendente (dono do produto): configurar SMTP próprio no Supabase e então `AUTH_EMAIL_ENABLED=true` na Vercel.

## 2026-12-21 — Página institucional antes do login
Pedida pelo dono do produto. O protótipo não tinha essa tela desenhada; feita com os tokens e componentes do Design System.
- `/` deixa de redirecionar e vira a página institucional pública: topo com Entrar, apresentação com prévia da caixa de atendimento (dados fictícios), recursos (WhatsApp, contatos, equipe; agenda, automações e SDR IA marcados "Em breve"), como funciona, dados protegidos e limites do produto (não é prontuário, sem orientação clínica), planos Start (2 usuários) e Professional (5 usuários) sem preço ("sob consulta").
- Quem já entrou vê "Ir para o painel". Links de convite que caírem em `/` continuam funcionando (LinkSession na página).
- Opcional: `NEXT_PUBLIC_CONTACT_WHATSAPP` liga o botão "Quero conhecer" para o WhatsApp comercial; vazio, a página mostra só Entrar.
- Alterados: src/app/page.tsx, src/app/globals.css (classes `lp-`), src/infrastructure/supabase/middleware.ts (`/` público), .env.example, docs/wiki/08-analise-etapas.md.
- Testes: typecheck, 29 testes unitários e next build passaram; página renderizada no Chrome em desktop e celular.

## 2026-12-21 — Agenda básica, quadro kanban de contatos e dados de demonstração
Pedido do dono do produto ("gerar em mock atendimentos e contatos... a parte de agenda e o quadro kanban com filtros das etiquetas"). Antecipa a parte de agenda da Etapa 08; automações seguem não iniciadas.
- **Criados:** supabase/migrations/0005_agenda.sql (aplicada no Supabase de produção), supabase/tests/agenda.sql, supabase/seed/demo_clinica_exemplo.sql (executado na Clínica Exemplo), src/modules/agenda/{schema,schema.test,queries,actions}.ts, src/app/(app)/agenda/{page,novo/page}.tsx, src/app/(app)/contatos/quadro/page.tsx, src/modules/crm/ui/board.tsx, src/shared/ui/auto-submit.tsx, docs/wiki/10-agenda-e-quadro.md.
- **Alterados:** menu (Agenda deixa de ser "Em breve"), painel (horários de hoje), ficha do contato (Agendar e próximos horários), lista de contatos (Lista | Quadro), src/modules/crm/{queries,schema}.ts, src/core/permissions.ts (agenda:view/edit), globals.css, MED_IA_ROADMAP.md.
- **Testes executados:** agenda.sql, crm.sql, whatsapp.sql e isolation.sql no PostgreSQL local passaram; mutações (tirar o gatilho de clínica cruzada; deixar atendente apagar) fizeram agenda.sql falhar, como deveria. 35 testes unitários (6 novos de datas e formulário da agenda), typecheck e next build passaram. Script de demonstração testado no PostgreSQL local (e não duplica se rodado duas vezes). Telas renderizadas no Chrome com dados fictícios (desktop e celular).
- **Não executado:** agenda.sql no Supabase de produção.

## 2026-12-21 — Campanhas (disparo de mensagens para contatos) e dados de demonstração
Pedido do dono do produto ("função para campanhas para disparo de mensagens como automação para os contatos e mock também"). Parte das automações da Etapa 08.
- **Criados:** supabase/migrations/0006_campaigns.sql (aplicada no Supabase de produção), supabase/tests/campaigns.sql, supabase/seed/demo_campanhas.sql (executado na Clínica Exemplo), src/modules/campanhas/{schema,schema.test,runner,actions,queries}.ts, src/app/(app)/campanhas/{page,nova/page,[id]/page}.tsx, src/app/api/campanhas/executar/route.ts, docs/wiki/11-campanhas.md.
- **Alterados:** src/modules/whatsapp/client.ts (envio de modelo), src/modules/whatsapp/ingest.ts (resposta SAIR/PARAR descadastra), ficha do contato (receber ou não campanhas), menu (Campanhas para owner/admin), src/core/permissions.ts, src/middleware.ts e middleware do Supabase (rota do agendador), crm/queries.ts, globals.css, .env.example (CRON_SECRET).
- **Testes executados:** campaigns.sql, agenda.sql, crm.sql, whatsapp.sql e isolation.sql no PostgreSQL local passaram; mutação (liberar campanhas para atendente) fez campaigns.sql falhar, como deveria. Teste de integração descartável pela API PostgREST com a Graph API simulada: lotes, descadastrado ignorado, falha registrada, parâmetro do nome no modelo, mensagem no histórico, sem reenvio ao repetir, agendador respeita a data. 40 testes unitários (5 novos), typecheck e next build passaram. Telas renderizadas no Chrome com dados fictícios.
- **Não executados:** envio real pela Meta (sem número conectado); campaigns.sql no Supabase de produção.
- **Pendente (dono do produto):** criar e aprovar modelos no WhatsApp Manager; CRON_SECRET e um serviço de cron para agendamentos.

## 2026-12-23 — WhatsApp Web pela extensão do Chrome
Pedido do dono do produto: "implemente a integração com o WhatsApp igual o WaSeller, via WhatsApp Web, ao invés de usar a API".
- **Criados:** extension/ (extensão e montagem), supabase/migrations/0007_whatsapp_web.sql, supabase/tests/whatsapp_web.sql, src/modules/whatsapp/{web,web.test,web-sync,channel}.ts, src/app/api/whatsapp/web/{conectar,sincronizar}/route.ts, docs/wiki/12-whatsapp-web.md.
- **Alterados:** ingest.ts (gravação separada da API oficial), atendimento (envio, avisos), campanhas (texto livre e ritmo pelo WhatsApp Web), configurações, package.json (@wppconnect/wa-js e montagem da extensão antes do build).
- **Correção:** no Atendimento, o clique em "Enviar" caía no link do nome do contato; agora envia.
- **Preservado:** API oficial, seus modelos e campanhas continuam funcionando como alternativa.
- **Testes executados:** 50 testes unitários, typecheck e next build; os 6 testes SQL no PostgreSQL 16 local; ponta a ponta no Chromium com a extensão instalada, o app e o banco locais e um WhatsApp Web **simulado**.
- **NÃO executados:** WhatsApp Web real com número real; migração 0007 em produção.
- **Pendente:** aplicar a migração 0007 antes de publicar; teste com número real.

## 2026-12-23 — Tema novo: Tailwind CSS 4 e componentes no padrão shadcn/ui
Pedido do dono do produto: "aplique um tema usando algum framework como material ou Bootstrap ou algo mais atual pois o template atual está muito simples e amador".
- **Escolha:** Tailwind CSS 4 com componentes no padrão shadcn/ui (Radix UI, ícones Lucide). O código dos componentes fica no repositório e as páginas continuam sendo renderizadas no servidor.
- **Criados:** postcss.config.mjs, components.json, src/shared/ui/{alert,avatar,badge,button,card,dropdown-menu,input,logo,page-parts,progress,table,user-menu}.tsx, src/shared/ui/cn.ts.
- **Alterados:** globals.css (agora só tokens), todas as telas e os componentes de src/shared/ui e src/modules/*/ui, src/core/auth/link-session.tsx (só o visual dos avisos), package.json, docs/wiki/03-design-system.md, MED_IA_ARCHITECTURE.md.
- **Mudanças de uso:** "Sair" foi para o menu do usuário no topo; busca de contatos no topo de todas as telas da clínica; no quadro, a lista "Mover para" virou um menu; na ficha, o histórico foi para a coluna principal.
- **Preservado:** regras de negócio, ações, consultas, permissões, banco e extensão do Chrome sem mudança.
- **Correção:** depois de salvar, a lista de situação (agenda e ficha) voltava a mostrar o valor antigo, embora o novo estivesse gravado; agora mostra o que foi salvo.
- **Testes executados:** typecheck, 50 testes unitários e next build; comparação automática de 23 telas antes e depois (campos, botões e links iguais, fora as mudanças de uso acima); cliques no Chromium (mover e arrastar no quadro, situação na agenda, busca, resposta rápida, sair, menu no celular). Tudo com um Supabase simulado e dados fictícios.
- **NÃO executados:** Supabase real, Safari e Firefox.
- **Pendente:** aprovação visual do dono do produto; o popup da extensão do Chrome continua com o visual anterior.

## 2026-12-23 — WhatsApp pelo servidor (QR code no MED.IA, sem Chrome aberto)
Pedido do dono do produto: "Aplique o plano usando a opção um" (conector próprio num processo sempre ligado da Vercel).
- **Criados:** connector/ (processo, testes e Dockerfile), vercel.json, supabase/migrations/0008_whatsapp_servidor.sql, supabase/tests/whatsapp_servidor.sql, src/modules/whatsapp/server.ts, src/app/api/whatsapp/servidor/sincronizar/route.ts, src/modules/atendimento/ui/whatsapp-web-card.tsx, docs/wiki/13-whatsapp-servidor.md.
- **Alterados:** Configurações (QR code como caminho principal; extensão recolhida como alternativa), ações de conectar e desconectar, avisos em Atendimento e Campanhas, web.ts, web-sync.ts, channel.ts, package.json (uqr, para desenhar o QR code), tsconfig.json, .env.example, .gitignore.
- **Preservado:** extensão do Chrome, API oficial, fila, ritmo das campanhas, descadastro e histórico.
- **Testes executados:** 51 testes unitários do site e 9 do conector, typecheck dos dois e next build; os 7 testes SQL no PostgreSQL 16 local; ponta a ponta no Chromium com site, banco e conector locais: QR code **real** do WhatsApp exibido na tela (sem leitura); com WhatsApp **simulado**, conectar, receber, responder, falha, troca de processo sem perder a fila, campanha, sessão encerrada, nova leitura e desconectar; imagem do contêiner montada, ligada e desligada.
- **NÃO executados:** número real conectado; estabilidade por dias; memória por número conectado.
- **Pendente:** teste com número reserva por 7 dias; plano Pro da Vercel para uso contínuo.

## 2026-12-23 — Página inicial nova e logo
Pedido do dono do produto: refazer só a página antes do login, com imagens, animações, logo e provas sociais. Nome confirmado: MED.IA.
- **Análise da página anterior:** nenhuma imagem do sistema, tudo em blocos iguais, sem movimento, sem marca própria; Agenda aparecia como "Em breve", embora já exista.
- **Criados:** src/app/_home/ (textos, cena da abertura, telas do sistema, depoimentos, animações, logo) e public/marca/ (logo em SVG para fundo claro, fundo escuro e símbolo).
- **Alterados:** src/app/page.tsx; globals.css (só o token da fonte de títulos, usada apenas nesta página).
- **Imagens:** capturas do próprio sistema com contatos fictícios.
- **Depoimentos:** seção pronta em src/app/_home/content.ts (`TESTIMONIALS`), oculta enquanto não houver depoimentos reais e autorizados.
- **Preservado:** entrada por link de convite, botão comercial opcional, login e telas internas (que continuam com o símbolo anterior).
- **Testes executados:** typecheck, 50 testes unitários e next build; página no Chromium em computador, tablet, celular, modo escuro, movimento reduzido e sem JavaScript.
- **NÃO executados:** Safari e Firefox.
- **Pendente (dono do produto):** depoimentos reais com autorização; aprovação da logo.

## 2026-12-23 — Logo e favicon no sistema interno
Pedido do dono do produto: levar a identidade visual (logo e favicon) para a parte interna do sistema.
- **Alterados:** src/shared/ui/logo.tsx (passa a ter a logo nova; o símbolo anterior sai), shell.tsx e auth-layout.tsx (versão para fundo escuro), src/app/_home/brand-logo.tsx (reaproveita a mesma logo), src/app/page.tsx (o favicon deixa de ser só desta página).
- **Criados:** src/app/{favicon.ico,icon.svg,apple-icon.png}, usados em todas as páginas.
- **Preservado:** cores, menu, textos e regras de negócio; ícone da extensão do Chrome.
- **Testes executados:** typecheck, 51 testes unitários e next build; 13 telas no Chromium em computador, e login, painel e admin em celular e modo escuro, com dados fictícios.
- **NÃO executados:** Safari, Firefox e atalho na tela inicial de um celular real.

## 2026-12-23 — Etiquetas do WhatsApp nas campanhas, ritmo do disparo e Quadro no menu
Pedido do dono do produto: cinco melhorias; autorizada a entrega 1 ("Começar pela entrega 1").
- **Criados:** connector/src/labels.ts, src/modules/whatsapp/labels.ts, supabase/migrations/0009_etiquetas_whatsapp.sql, supabase/tests/etiquetas_whatsapp.sql.
- **Alterados:** connector/src/{session,types,connector.test}.ts; src/modules/whatsapp/{server,web}.ts; src/modules/campanhas (público por etiqueta do celular, intervalo de 30 a 60 s, só das 8h às 20h); telas de campanha; menu lateral, ícones e destaque do item ativo; docs/wiki 10, 11 e 13; roadmap.
- **Correção:** contato com nome provisório ("WhatsApp 1234") não é mais cumprimentado como "WhatsApp".
- **Preservado:** etiquetas do MED.IA em Contatos, na API oficial e na extensão; descadastro; teto de 200 por dia.
- **Testes executados:** 53 testes unitários do site e 11 do conector, typecheck dos dois e next build; 8 testes SQL no PostgreSQL 16 local; ponta a ponta no Chromium com WhatsApp **simulado** (etiquetas, público, disparo, noite, reinício, desconexão) e repetição dos roteiros do servidor e da extensão.
- **NÃO executados:** etiquetas e listas de um número real; envio real.
- **Pendente:** aplicar a migração 0009 em produção antes de publicar; teste com número reserva.

## 2026-12-24 — Conversas do celular, mensagem agendada e assistente do primeiro contato
Pedido do dono do produto: Atendimento e Contatos refletirem o WhatsApp conectado, remover os dados de exemplo e finalizar o resto do plano (entregas 2 e 3).
- **Criados:** connector/src/history.ts, src/modules/whatsapp/history.ts, src/modules/ai-engine/{first-contact,first-contact.test,runner,queries,actions}.ts e ui.tsx, src/modules/atendimento/ui/scheduled-list.tsx, src/shared/ui/keep-values.ts, supabase/migrations/0010_conversas_agendamento_assistente.sql, supabase/tests/conversas_agendamento_assistente.sql, supabase/seed/apagar_demo_clinica_exemplo.sql, docs/wiki/14-assistente-primeiro-contato.md.
- **Alterados:** connector/src/{session,supervisor,labels,messages,types,connector.test}.ts; src/modules/whatsapp/{ingest,server,web,web-sync}.ts; Atendimento (agendar, assistente, "Mostrar mais conversas", data entre as mensagens); Configurações; permissões (ai:manage); formulários; telefone de fora do Brasil; docs/wiki 9 e 13; .env.example; package.json (@anthropic-ai/sdk).
- **Mudança de regra:** pelo servidor, mensagem mandada pelo celular a quem não é contato agora abre conversa e contato. Pela extensão continua como antes.
- **Correções:** a lista da equipe em "Transferir" vinha vazia (faltava o vínculo no banco); formulário recusado perdia o que a pessoa tinha escrito.
- **Preservado:** API oficial, extensão, campanhas, etiquetas e ritmo de envio.
- **Testes executados:** 60 testes unitários do site e 14 do conector, typecheck dos dois e next build; 9 testes SQL no PostgreSQL 16 local; ponta a ponta no Chromium com WhatsApp e IA **simulados**, e repetição dos roteiros do servidor, das etiquetas e da extensão.
- **NÃO executados:** importação e agendamento com número real; respostas da IA real.
- **Pendente:** aplicar 0009 e 0010 e apagar os dados de exemplo em produção; nova leitura do QR code; chave da Anthropic e informações da clínica; aviso de privacidade.

## 2026-12-24 — Etapa 06 (celular, agenda, etiquetas e clínicas)
Pedido do dono do produto: caixa de mensagens quebrada no celular, importar os contatos, selecionar etiquetas e escolher a clínica, com um WhatsApp por clínica.

**Produção:** migrações 0009 e 0010 aplicadas, dados de exemplo apagados e PR 6 publicado em 24/12, com autorização do dono do produto. O número real foi lido de novo e as primeiras conversas chegaram.

**Atendimento:** conversa em tela cheia no celular, cabeçalho em uma linha, caixa de texto que cresce sozinha e continua visível com o teclado aberto; transferência em menu, agora também no celular; corrigida uma repetição de chave que podia duplicar a conversa ao trocar de contato; filtro por etiqueta do WhatsApp.
**Contatos e Quadro:** agenda do celular importada (origem "Agenda do celular"); filtro e selo das etiquetas do WhatsApp.
**Clínicas:** Super Admin abre qualquer clínica ativa e vê o WhatsApp de cada uma; troca pelo menu; entrada registrada no histórico.
**Criados:** 0011_contatos_etiquetas_clinicas.sql e teste, connector/src/contacts.ts, clinic-menu.tsx, transfer-menu.tsx, tag-options.tsx, organizations/clinic.ts.
**Testes:** unitários do site e do conector, SQL e navegador com WhatsApp simulado. Não testado: agenda e etiquetas de um número real, teclado em aparelho real.

**Publicado em 24/12:** migração 0011 aplicada e PR 7 no ar; 603 contatos da agenda do número real chegaram.

## 2026-12-24 — Etapa 07, Entrega 1: recepção e dúvidas
Pedido do dono do produto: menos contato humano em coisas simples; escolhida a "Entrega 1: recepção e dúvidas".
- **Criados:** página Assistente (src/app/(app)/assistente), src/modules/ai-engine/suggestion-box.tsx, supabase/migrations/0012_recepcao_e_duvidas.sql, supabase/tests/recepcao_e_duvidas.sql.
- **Alterados:** src/modules/ai-engine (perguntas e respostas, modo Sugerir ou Automático, quem é atendido, volta depois da equipe, resultado), Atendimento (sugestão, marcas na lista, Parar e Ligar de novo), Configurações (a assistente passou para página própria), menu e ícones, docs/wiki 13 e 14, roadmap.
- **Mudança de regra:** por padrão atende todos os contatos, e não só o primeiro contato; a opção anterior continua disponível.
- **Preservado:** textos fixos de saúde e urgência, limite mensal, consumo por clínica, envio, campanhas e agendamento.
- **Correção:** mensagem escrita no mesmo instante da resposta da assistente ficava sem resposta.
- **Testes executados:** 64 testes unitários do site e 15 do conector, typecheck e next build; 11 testes SQL no PostgreSQL 16 local; navegador com WhatsApp e IA **simulados**: roteiro novo e repetição dos anteriores.
- **NÃO executados:** respostas da IA real; número real.
- **Pendente:** aplicar a 0012 antes de publicar; chave da Anthropic na Vercel; informações e perguntas da clínica; aviso de privacidade.

## 2026-12-24 — Fotos, depoimentos de exemplo e identidade visual no sistema interno
Pedido do dono do produto: pessoas que não existem para as provas sociais, banners mais realistas, animações com sombra e a identidade da logo também no sistema interno, por ser um modelo de teste.
- **Criados:** fotos geradas por IA (Stable Diffusion XL, rodado localmente) em src/app/_home/img/ e src/shared/ui/img/; BrandArches e BrandBanner.
- **Alterados:** página inicial (foto na abertura, na segurança e no rodapé; três depoimentos fictícios, identificados na tela; sombras e movimento ao rolar); login (foto e curvas da logo); menu lateral, títulos, ícones e faixa da Visão geral.
- **Correção de texto:** a página dizia que só a equipe da clínica acessa os dados; agora cita também a administração do MED.IA.
- **Preservado:** planos e preços do site, regras de negócio, pastas e banco.
- **Testes executados:** typecheck, 64 testes unitários e next build; página inicial no Chromium em computador, tablet, celular, modo escuro, movimento reduzido e sem JavaScript; telas internas com dados fictícios.
- **NÃO executados:** Safari e Firefox.
- **Pendente (dono do produto):** trocar os depoimentos de exemplo por reais, com autorização, antes de vender o sistema.

## 2026-12-24 — Entrega 1 publicada; assistente em espera; base das automações sem IA (em andamento)
- Migração 0012 aplicada em produção e PR 8 publicado. A assistente segue desligada, em espera a pedido do dono do produto.
- Criados supabase/migrations/0014_automacoes.sql (horários do profissional, bloqueio de horário duplicado, lembrete com resposta e regras) e supabase/tests/automacoes.sql. **Não aplicada em produção e sem telas**: aguarda a decisão sobre o construtor de fluxos.
- Testes: os 12 testes SQL passaram em PostgreSQL 16 local. Eles rodaram às 5h de Brasília: o envio do lembrete e da retomada só acontece de dia e ainda não foi exercitado.

## 2026-12-24 — Etapa 1 do plano geral: planos e acessos
Autorizada pelo dono do produto. **Publicada em 24/12:** migração 0013 aplicada e PR 10 no ar.
- **Criados:** supabase/migrations/0013_planos_e_acessos.sql, supabase/tests/planos_e_acessos.sql, /clinicas (conta Alpha), /admin/clinicas/[id], src/app/admin/layout.tsx, src/core/organizations/queries.ts e src/modules/whatsapp/number-cell.tsx.
- **Planos:** Start (1 clínica, 2 usuários, sem IA), Premium (1 clínica, 5 usuários, IA) e Alpha (várias clínicas, 5 usuários em cada, IA). Limites no banco e no servidor. O antigo Professional vira Premium. Mudar para um plano menor não apaga nada: o sistema pede para resolver antes o que passa do limite.
- **Acessos:** Alpha abre só as clínicas da própria conta; cada pessoa da equipe fica em uma clínica; Médico vê a própria agenda, as conversas em que é responsável e os contatos delas, sem cadastrar nem transferir. O papel Administrador deixa de ser oferecido, mas continua valendo para quem já tem.
- **Admin master (antes Super Admin):** vê todas as contas e pessoas, muda plano e papel. Para abrir uma clínica, informa o motivo; o acesso vale 8 horas e a clínica vê a data e o motivo em Configurações.
- **Corrigido:** o link do convite sumia da tela quando a pessoa convidada ocupava a última vaga do plano.
- **Preservado:** WhatsApp, campanhas, regras da assistente e página inicial (ainda cita Professional, até os preços serem aprovados). A base das automações passou de 0013 para 0014 e segue sem aplicar.
- **Testes executados:** 13 testes SQL em PostgreSQL 16 local; migração 0013 sobre dados do formato antigo; typecheck; 68 testes unitários; next build; telas no Chromium com médico, atendente, responsável, Alpha e admin master, com login e convite simulados.
- **NÃO executados:** produção, convite real, Safari e Firefox.
- **Pendente (dono do produto):** autorizar a publicação e dizer se cada um dos 3 administradores atuais é Alpha, médico ou atendente.

## 2026-12-24 — Etapa 08: mensagens automáticas
Pedido do dono do produto: ativar as automações, começando por mensagens conforme situação, etiqueta, agendamento e falta de resposta.
- **Criados:** página Automações (lista, modelos prontos, lembrete da véspera, últimas ações), src/modules/automacoes, docs/wiki/15-automacoes.md, supabase/migrations/0015_horarios.sql e supabase/tests/horarios.sql (separados da 0014; **não aplicar ainda**, faltam as telas).
- **Alterados:** 0014 (gatilhos de situação do contato e do horário), troca com o WhatsApp (roda as automações), Atendimento (marca "Automação" na mensagem), menu e permissões.
- **Preservado:** envio, campanhas, mensagem agendada, assistente (desligada) e agenda. Nenhuma automação vem ligada.
- **Testes executados:** 14 testes SQL em PostgreSQL 16 local, desta vez em horário comercial (lembrete e retomada exercitados); typecheck; 74 testes unitários; next build; telas no Chromium em computador e celular, com login e WhatsApp **simulados**.
- **NÃO executados:** envio pelo número real, Safari e Firefox.
- **Publicada em 24/12:** migração 0014 aplicada e PR 11 no ar. Todas as automações seguem desligadas, por escolha do dono do produto, até a clínica revisar os textos.
- **Ajustes depois da revisão:** a agenda mostra "Pediu para remarcar"; o texto do gatilho de situação avisa que mudanças do sistema também contam.

## 2026-12-24 — Correções do relatório (bugs 1, 2, 5 e 7)
Autorizada pelo dono do produto ("Publicar e corrigir os três").

- **Contato excluído** não volta pela agenda do celular, por etiqueta nem por conversa antiga. Se escrever de novo ou for recadastrado, continua sem receber mensagens se tinha pedido (migração `0016_correcoes.sql`; guarda só um código do número).
- **"Cancelar"** deixou de tirar a pessoa das mensagens.
- **Mensagem recebida**, pedido de "SAIR", não lidas e situação são gravados juntos: uma falha no meio não perde mais o pedido. Resolve também a contagem de não lidas (bug 7).
- **Pendente:** aplicar a 0016 antes de publicar. A 0015 (horários) segue sem aplicar.

## 2026-12-24 — Etapa 3 (agenda e lembretes)
Autorizada pelo dono do produto ("autorizado"). A 0016 foi aplicada e o PR 13 publicado antes desta etapa.

- **Editar e remarcar** horário, com volta para "Aguardando confirmação", novo lembrete e aviso da data nova.
- **Horários de atendimento** por profissional, bloqueio de horário duplicado (profissional ou contato), sugestão dos livres e **encaixe**.
- **Agenda:** filtro por profissional, "Lembrete enviado" e erro visível ao mudar a situação.
- **Correção:** horário de quem saiu da equipe não trava mais ao mudar de situação.
- **Fora desta entrega:** lembrete por e-mail, que depende de domínio próprio e serviço de envio.
- **Pendente:** aplicar a migração `0015_horarios.sql` antes de publicar.

## 2026-12-24 — Etapa 2 (LGPD) — publicada
Autorizada pelo dono do produto ("Autorizar etapa 2"). A 0015 (etapa 3, horários) foi aplicada e publicada antes, em 24/12.
- **Login em duas etapas** por aplicativo de códigos: obrigatório para admin master, Alpha e responsável, opcional para os demais; conferido no site e no banco. Senha nova é recusada se estiver em vazamento conhecido.
- **Cópia dos dados** do contato em arquivo, **exclusão com espera de 7 dias** (antes era na hora) e **prazo de guarda** das mensagens por clínica, com limpeza automática. Tudo registrado.
- **Página `/privacidade`** e link no rodapé.
- **Criados:** supabase/migrations/0017_lgpd.sql, supabase/tests/lgpd.sql, src/core/privacy/, src/core/auth/{mfa.ts,mfa-actions.ts,mfa-setup.tsx,code-field.tsx,leaked-password.ts}, src/app/{seguranca,privacidade}, src/app/(app)/contatos/[id]/exportar, src/modules/crm/events.ts, docs/wiki/16-lgpd.md.
- **Alterados:** sessão, ações de login e de equipe, ficha do contato, Configurações, Equipe, Administração, menu do usuário, rodapé, .env.example. Testes crm.sql e contatos_etiquetas_clinicas.sql ajustados: excluir contato direto pelo usuário deixou de ser permitido e o excluído sai das etiquetas.
- **Preservado:** contatos, conversas, automações e agenda sem mudança de regra; sem prazo escolhido, nada é apagado.
- **Testes:** typecheck, 81 testes, build, 16 testes de banco em PostgreSQL 16 local e telas no Chromium (1280 e 360 px) com login simulado.
- **Não testados:** aplicativo de códigos no Supabase real, consulta real ao Have I Been Pwned, tarefa do pg_cron (não existe no banco local).
- **Pendências:** revisão do advogado; empresa, encarregado e e-mail de privacidade; escolher o que importar da agenda; CSP; bibliotecas com alerta (exigem versões novas do Next e do Zod).

## 2026-12-24 — Código do celular no login passa a ser opcional
Pedido do dono do produto. A exigência começa desligada e o admin master liga ou desliga em Administração; a mudança fica registrada.
- **Criados:** supabase/migrations/0018_codigo_no_login.sql, supabase/tests/codigo_no_login.sql.
- **Alterados:** src/core/auth/{mfa,session}.ts, src/core/organizations/actions.ts, src/app/admin/page.tsx, src/app/privacidade/page.tsx, docs/wiki/16-lgpd.md.
- **Preservado:** quem cadastrou um aparelho continua protegido; senha vazada, cópia, exclusão e prazo de guarda sem mudança.
- **Testes:** typecheck, testes unitários, build, testes de banco em PostgreSQL 16 local e telas no Chromium com login simulado.

## 2026-12-24 — Apagar conversa no Atendimento
Pedido do dono do produto.
- **Novo:** ⋮ › Apagar conversa, com confirmação, para responsável e administrador, em conversas abertas e concluídas. Apaga só no MED.IA; o contato, o "SAIR" e o celular da clínica não mudam.
- **O apagado não volta** quando o celular reenvia as conversas. A pessoa segue conhecida para as automações, e "Parar" a assistente continua valendo na próxima conversa. Campanha não manda outra mensagem no lugar da que foi apagada na fila.
- **Criados:** supabase/migrations/0019_apagar_conversa.sql, supabase/tests/apagar_conversa.sql.
- **Alterados:** src/app/(app)/atendimento/page.tsx, src/modules/atendimento/{actions.ts,ui/transfer-menu.tsx}, src/modules/whatsapp/ingest.ts, src/core/permissions.ts e teste, docs/wiki/{09,16}.
- **Testes:** typecheck, 81 testes, build, 18 testes de banco em PostgreSQL 16 local e telas no Chromium (1280 e 360 px) sobre banco local, com login simulado.
- **Não testados:** Supabase de produção e WhatsApp real.
- **Pendente:** aplicar a migração 0019 e publicar.
