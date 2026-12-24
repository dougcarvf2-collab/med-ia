# Etapa 04 · Fundação: como colocar para rodar

Você precisa de uma conta no Supabase (supabase.com) e do Node.js 20 ou mais novo no computador.
**As chaves ficam só na sua máquina e no seu provedor de hospedagem. Não cole chaves em chats, e-mails ou no Git.**

## 1. Criar o projeto no Supabase
1. Novo projeto, região **South America (São Paulo)**. Guarde a senha do banco num gerenciador de senhas.
2. **Authentication › Sign In / Providers › Email:** desligue **Allow new users to sign up**. Sem isso, qualquer pessoa cria conta. Aqui só entra quem foi convidado.
3. No mesmo lugar, defina o tamanho mínimo de senha em **10**.
4. **Authentication › URL Configuration:** em *Site URL* coloque o endereço do site (em teste: `http://localhost:3000`) e, em *Redirect URLs*, `http://localhost:3000/auth/callback`.

## 2. Criar as tabelas e conferir a segurança
1. **SQL Editor:** cole o conteúdo de `supabase/migrations/0001_foundation.sql` e execute. Depois, da mesma forma, `supabase/migrations/0002_crm.sql` (Etapa 05, CRM). A ordem importa.
2. Cole `supabase/tests/isolation.sql` e execute. O resultado esperado é **OK: isolamento entre organizações verificado**. Qualquer linha começando com `FALHOU` significa que um dado vaza entre clínicas: pare e avise. O teste não deixa dados no banco. Em seguida rode `supabase/tests/crm.sql`; o esperado é **CRM: todas as verificações passaram**.

## 3. Primeiro Super Admin (você)
1. **Authentication › Users › Add user:** seu e-mail e uma senha forte, com *Auto Confirm User* marcado.
2. No SQL Editor:
   ```sql
   update public.profiles set is_super_admin = true
   where id = (select id from auth.users where email = 'SEU_EMAIL_AQUI');
   ```

## 4. Rodar o site
```bash
cp .env.example .env.local     # preencha com os valores de Project Settings › API
npm install
npm run typecheck
npm test
npm run dev                    # http://localhost:3000
```
Entre com o e-mail do passo 3. Você cai em **/admin**: crie uma clínica de teste informando o e-mail do responsável. Ele recebe o convite, cria a senha e entra no painel.

### Trocar de clínica
Em **Super Admin › Clínicas**, o botão **Abrir** entra na clínica com acesso de responsável, e o nome da clínica no menu troca entre elas. Cada entrada do Super Admin fica no histórico da clínica (`organization.entered`). Quem faz parte de mais de uma equipe também troca pelo menu, com o papel que tem em cada uma. Cada clínica conecta um único WhatsApp, e o mesmo número não entra em duas. Clínica suspensa não abre. Regras no banco: `is_member` e `has_org_role` (0011).

## 5. O que a fundação entrega
| Pedido do roadmap | Onde está |
|---|---|
| Autenticação e recuperação de acesso | `src/core/auth/actions.ts`, páginas `login`, `recuperar-senha`, `definir-senha` |
| Cadastro de organizações | `/admin` (Super Admin), `create_organization()` no banco |
| Cadastro de usuários | `/equipe` (convite por e-mail) |
| Permissões | `src/core/permissions.ts` (servidor) + políticas RLS (banco) |
| Isolamento multi-tenant | RLS em todas as tabelas, testado em `supabase/tests/isolation.sql` |
| Limite por plano | gatilho `enforce_seat_limit` (Start: 2 usuários; Premium e Alpha: 5 por clínica). Clínicas por conta e IA por plano: migração 0013 |
| Auditoria | tabela `audit_logs`, escrita por `src/core/audit.ts` |
| Painel administrativo inicial | `/admin`, `/configuracoes` |

## 6. Decisões tomadas nesta etapa (revise)
- Cada usuário pertence a **uma** clínica (a mais antiga, se houver mais de uma).
- Papéis: Responsável (owner), Administrador, Atendente. Ninguém cria um Responsável pela tela de equipe.
- Planos Start, Premium (antigo Professional) e Alpha: limites em `src/core/permissions.ts` e no banco (0013).
- Convite e recuperação usam o e-mail padrão do Supabase, que tem limite de envios. Para produção é preciso configurar um provedor de e-mail próprio (SMTP).
- Enquanto não houver SMTP (`AUTH_EMAIL_ENABLED` diferente de `true`), o convite gera um link para copiar ou mandar pelo WhatsApp, e em **Equipe › Gerar link de acesso** o administrador gera um link de nova senha para qualquer pessoa abaixo dele.
- Para ligar o e-mail: Supabase › Authentication › Emails › SMTP Settings (ex.: Brevo, Resend ou o e-mail do domínio), depois `AUTH_EMAIL_ENABLED=true` na Vercel e novo deploy.
- Hospedagem (Cloudflare) e domínio ainda não estão configurados: ficam para a Etapa 10.

## 7. O que NÃO foi verificado
Ver o relatório de entrega no `MED_IA_CHANGELOG.md`.
