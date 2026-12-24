# Etapa 06 · WhatsApp oficial e atendimento

## O que a equipe faz
| Tela | Quem |
|---|---|
| **Atendimento** (`/atendimento`): filas Pendentes (sem responsável), Minhas, Todas e Concluídas; busca por nome; conversa com histórico; respostas rápidas; Assumir, Transferir, Concluir e Reabrir. Atualiza sozinha a cada 6 s. | Toda a equipe |
| **Configurações › WhatsApp oficial**: conectar o número da clínica (Phone number ID, WABA ID, token) e ver a URL do webhook | Responsável e administrador |
| **Ficha do contato**: botão "Abrir conversa" quando há conversa aberta | Toda a equipe |
| **Painel**: conversas pendentes e minhas | Toda a equipe |

## Regras
- **Uma conexão (número) por clínica**; um número não pode estar em duas clínicas.
- **Janela de 24h da Meta:** resposta livre só até 24h depois da última mensagem do paciente. Depois disso a caixa de resposta fica bloqueada com aviso; mensagens de modelo aprovadas entram na Etapa 08.
- Mensagem nova de número desconhecido cria o contato (origem WhatsApp, nome do perfil) e abre conversa **pendente**. Contato "Novo" ou "Inativo" que escreve passa a "Em atendimento".
- Acha o contato já cadastrado mesmo quando o WhatsApp manda o celular sem o 9.
- Mídia (foto, áudio, documento) aparece como aviso "[imagem recebido — abra no celular da clínica]". Download de mídia fica para depois do MVP.
- Status das mensagens enviadas: Enviando → Enviada → Entregue → Lida (ou Falhou, com o motivo da Meta). Um status atrasado não desfaz um mais novo.
- Transferência, conclusão e reabertura ficam registradas na conversa.
- **Mensagem agendada** (relógio ao lado de Enviar, só pelo WhatsApp Web): dia e hora de Brasília, com editar e cancelar na própria conversa. Sai pelo servidor na hora marcada, mesmo que o paciente já tenha escrito. Com o WhatsApp desconectado, espera até 12 horas; depois aparece como não enviada.
- **Apagar conversa** (⋮ › Apagar conversa, com confirmação; responsável e administrador): apaga a conversa e as mensagens no MED.IA, sem volta, e cancela o que estava agendado ou na fila. O contato, o pedido de SAIR e o celular da clínica não mudam. Ler o QR code de novo não traz de volta o que foi apagado; se a pessoa escrever, abre uma conversa nova. Fica registrado quem apagou (`conversation.deleted`). Banco: `supabase/migrations/0019_apagar_conversa.sql`; teste: `supabase/tests/apagar_conversa.sql`.

## Segurança
- O webhook só grava algo com **assinatura válida** (`X-Hub-Signature-256` com o segredo do app). Repetições da Meta são ignoradas.
- O **token de acesso** da clínica fica no banco numa coluna que o navegador não consegue ler (nem o responsável). Só o servidor o usa para enviar.
- Mensagens só entram pelo servidor (webhook) e só saem por ação do servidor depois de conferir a permissão. A equipe só muda situação e responsável da conversa.
- Testado em `supabase/tests/whatsapp.sql`.

## Como ligar (uma vez, na plataforma)
1. No [Meta for Developers](https://developers.facebook.com/), crie um app do tipo Business com o produto WhatsApp.
2. Na Vercel, adicione `WHATSAPP_APP_SECRET` (segredo do app) e `WHATSAPP_VERIFY_TOKEN` (um texto que você inventa) e faça Redeploy.
3. No app da Meta › WhatsApp › Configuração, cadastre o webhook: URL `https://med-ia-neon.vercel.app/api/whatsapp/webhook`, token de verificação = o mesmo `WHATSAPP_VERIFY_TOKEN`, e assine o campo **messages**.

## Como ligar (por clínica)
1. Na conta WhatsApp Business da clínica, gere um **token permanente** (usuário do sistema com permissão `whatsapp_business_messaging`).
2. No MED.IA, em Configurações › WhatsApp oficial, informe o número, o Phone number ID, o WABA ID (opcional) e o token. O sistema confere com a Meta antes de salvar.

## Fora desta etapa
Mensagens de modelo (fora das 24h), envio e download de mídia, vários números por clínica, notas internas na conversa, assistente de IA (Etapa 07).
