# MED.IA — Arquitetura (proposta, aguardando aprovação)

Status: **proposta**. Nenhuma mudança estrutural antes da aprovação.

## Estilo
Monólito modular. Uma aplicação Next.js (App Router) com fronteiras explícitas entre módulos. Um módulo só fala com outro pela sua API pública (`index.ts`), nunca importando arquivos internos.

## Pastas
```
src/
  app/                  rotas Next.js (só composição: páginas chamam módulos)
    (auth)/             login, recuperar senha
    (painel)/           layout com menu lateral e cabeçalho
    admin/              Super Admin
    api/webhooks/       entrada do WhatsApp
  core/                 base compartilhada: auth, organizações, usuários, permissões, planos/produtos habilitados, auditoria
  products/
    medical/            configuração do MED.IA Medical (menu, módulos ativos, textos, SDR Medical)
    sdr/                reservado para o MED.IA SDR (vazio até a Etapa 09)
  modules/
    crm/                contatos, etiquetas, histórico, situação
    atendimento/        conversas, caixa de entrada, transferência, atribuição
    whatsapp/           cliente da Cloud API, webhooks, idempotência, filas de envio
    agenda/             compromissos, confirmações
    automacoes/         modelos de fluxo, gatilhos, execuções
    ai-engine/          agentes, instruções, execuções, consumo (só se a IA entrar no MVP)
  shared/
    ui/                 componentes do Design System (Tailwind CSS 4, padrão shadcn/ui)
    lib/                utilitários sem regra de negócio
  infrastructure/       acesso a banco, Supabase, storage, logs, fila, config
```
Cada módulo: `domain/` (tipos e regras), `server/` (consultas e ações de servidor), `ui/` (componentes da tela), `index.ts` (API pública).

## Multi-tenant
- Toda tabela de negócio tem `organization_id`.
- Row Level Security no PostgreSQL por `organization_id`, mais verificação no servidor (dupla barreira).
- Produtos habilitados por organização em `organization_products` (Medical agora; SDR depois).

## Entidades iniciais
organizations, users, memberships (papel por organização), organization_products, contacts, contact_tags, contact_events (histórico), conversations, messages, whatsapp_accounts, appointments, automation_templates, automation_runs, audit_logs.

## WhatsApp
Webhook valida assinatura da Meta; grava o evento bruto com `message_id` único (idempotência); processamento assíncrono; envio por fila com retentativa e respeito aos limites da API; tokens só no servidor.
Alternativa sem a Meta: extensão do Chrome no WhatsApp Web da clínica, que sincroniza com `api/whatsapp/web/` por token próprio (ver `docs/wiki/12-whatsapp-web.md`).

Conexão por QR code, sem Chrome aberto: `connector/` é um processo sempre ligado (Vercel Daemon, `vercel.json`) que mantém o número de cada clínica conectado e troca mensagens por `api/whatsapp/servidor/`. É a única peça fora do monólito, porque as funções da Vercel são desligadas após alguns minutos (ver `docs/wiki/13-whatsapp-servidor.md`).

## Segurança desde a fundação
Segredos em variáveis de ambiente; nada sensível no cliente; validação de entrada em toda ação de servidor; auditoria de ações administrativas; LGPD a definir com assessoria (retenção, exclusão, incidentes).
