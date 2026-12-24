# WhatsApp pelo servidor (23/12/2026)

A clínica lê um QR code em **Configurações › WhatsApp Web** e a conexão fica num processo sempre ligado, sem extensão e sem Chrome aberto. O conector usa o mesmo protocolo do WhatsApp Web pela biblioteca [Baileys](https://github.com/WhiskeySockets/Baileys) (MIT), sem navegador. A extensão (página 12) e a API oficial continuam como alternativas; cada clínica usa um caminho por vez.

## Como funciona
1. O administrador clica em **Conectar com QR code**. O pedido fica no banco por 5 minutos.
2. O conector (`connector/`, um Vercel Daemon) assume a clínica, grava o QR code e a tela mostra.
3. Lido o QR code, o conector mantém a ligação, entrega o que chega ao site e envia o que está na fila.

Fila, ritmo de campanhas, descadastro, tipos de mensagem e histórico são os mesmos da extensão: o conector chama `/api/whatsapp/servidor/sincronizar`, que usa `syncExtension`.

## Conversas que já estavam no celular
- O WhatsApp só manda o passado **logo depois da leitura do QR code**. Número conectado antes desta versão: desconecte e leia de novo.
- Entram conversas individuais dos últimos 90 dias, até 50 mensagens de cada e até 1.000 conversas por parte recebida. Sem mensagem há mais de 30 dias: entra em Concluídas. Grupos, status e a conversa consigo mesmo ficam de fora. Mídia aparece como aviso.
- Nome do contato: agenda do celular, título da conversa, nome do perfil e, sem nenhum, "WhatsApp 1234" (trocado quando o nome aparece).
- Mensagem mandada pelo celular também abre conversa e contato.
- Repetir não duplica. Se o processo parar no meio, o que falta fica guardado, criptografado, e segue depois.
- Código: `connector/src/history.ts`, `src/modules/whatsapp/history.ts`, `import_whatsapp_chats` (0010).

## Agenda do celular
- Todo mundo com nome salvo na agenda do WhatsApp entra em Contatos com a origem "Agenda do celular". Quem já é contato não muda, só o nome provisório "WhatsApp 1234".
- Vem logo depois do QR code e quando alguém novo é salvo. Quem conectou antes desta versão não precisa ler o QR code de novo.
- Enquanto a pessoa não conversa com a clínica, ela não aparece no Quadro sem filtro, não conta como contato novo no painel, e não entra em campanha sem etiqueta. A assistente responde quando ela escreve, se estiver configurada para todos os contatos. Na primeira conversa, a origem passa a "WhatsApp".
- Contato apagado no MED.IA só volta se o número for conectado de novo ou o nome mudar no celular.
- Código: `connector/src/contacts.ts`, `import_whatsapp_contacts` (0011).

## Etiquetas do WhatsApp
- O conector lê as etiquetas do WhatsApp Business e as listas do WhatsApp comum, com quem está em cada uma. Só leitura: nada volta para o celular. Em **Campanhas › Nova campanha** elas substituem as etiquetas do MED.IA (que continuam em Contatos e nas campanhas pela API oficial ou pela extensão).
- Na primeira conexão pede tudo; depois recebe só as mudanças. A cada mudança manda ao site a foto completa, que é trocada de uma vez (`replace_whatsapp_labels`). Sem confirmação do site, insiste a cada minuto. Uma falha nas etiquetas não segura mensagens.
- Listas automáticas (não lidas, grupos) e grupos ficam de fora. Conversa sem telefone informado pelo WhatsApp é contada na tela e não recebe.
- Quem recebe uma etiqueta e ainda não é contato é cadastrado (origem "Agenda do celular"). Contatos, Quadro e Atendimento filtram por etiqueta do WhatsApp (`contact_whatsapp_labels`, 0011).
- As etiquetas são apagadas ao desconectar ou trocar de número. Campanha agendada com etiqueta de uma conexão anterior não envia para ninguém: crie outra.
- Código: `connector/src/labels.ts`, `src/modules/whatsapp/labels.ts`. Banco: `0009_etiquetas_whatsapp.sql`, teste `supabase/tests/etiquetas_whatsapp.sql`.

## Regras
- **Um processo por número.** A trava (`lease_worker`, `lease_until`, 60 s) é renovada a cada 3 s. Só quem tem a trava lê ou grava a sessão. Numa publicação, o processo antigo termina os envios, entrega o que recebeu e solta a trava; o novo assume em segundos.
- Queda de conexão: reconecta sozinho, com espera crescente até 1 minuto. As respostas ficam na fila até 12 horas.
- Site fora do ar: o que chegou fica guardado, criptografado, e é entregue depois.
- `encerrado` (aparelho removido no celular), `bloqueado` e `numero_em_uso` não são tentados de novo: a tela pede nova leitura.
- Desconectar remove o aparelho no WhatsApp e apaga a sessão. Se o conector estiver parado na hora, confira "Aparelhos conectados" no celular.

## Segurança
- A sessão dá acesso ao WhatsApp da clínica. Fica em `whatsapp_session_data` com AES-256-GCM, e os identificadores (que contêm telefones) viram códigos HMAC. Nenhum usuário do sistema lê a tabela, o QR code ou a trava pelo banco; o QR code só aparece para quem tem `whatsapp:manage`.
- A chave não fica no banco: sai de `WHATSAPP_SESSION_KEY` ou, sem ela, de `SUPABASE_SERVICE_ROLE_KEY`. Trocar a que estiver em uso exige nova leitura do QR code em todas as clínicas.
- A senha entre conector e site também sai da chave de serviço. Não há segredo novo para cadastrar.
- Os registros do conector trazem só a clínica e o evento, sem telefone nem texto. O registro interno da biblioteca fica desligado.

## Hospedagem e custo
- `vercel.json` › `daemons.whatsapp`: 1 processo de 1 GB em `iad1`. **Nunca use mais de uma região ou instância sem necessidade:** a trava evita conexão dupla, mas cada instância é cobrada. Daemons estão em beta e só rodam em produção.
- No plano gratuito, a cota de 420 GB-hora acaba em cerca de 17 dias de uso contínuo, e o conector para até o mês seguinte. O uso contínuo exige o Pro.
- É um contêiner comum: pode rodar em Fly.io ou Railway com `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e `NEXT_PUBLIC_SITE_URL`.

## Riscos
- **Não é oficial:** o WhatsApp pode bloquear o número. Não há recurso para burlar detecção.
- Quando o WhatsApp muda, a conexão pode parar. Acompanhe os avisos de segurança da Baileys e atualize a versão em `connector/package.json`.

## Para quem mantém
- `cd connector && npm ci && npm test && npm run typecheck` (Node 24). Banco: `supabase/migrations/0008_whatsapp_servidor.sql`, teste em `supabase/tests/whatsapp_servidor.sql`.
- Acompanhar: Vercel › projeto › **Daemons** › `whatsapp` e os registros `started`, `claimed`, `open`, `closed`, `sync_failed`, `memory`.
