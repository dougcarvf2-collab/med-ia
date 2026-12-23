# WhatsApp Web pela extensão do Chrome (23/12/2026)

> O caminho principal passou a ser o QR code no próprio MED.IA, sem Chrome aberto: veja `13-whatsapp-servidor.md`. A extensão continua como alternativa.

A clínica usa o próprio número pelo WhatsApp Web, sem conta na Meta, como faz o WaSeller. Uma extensão do Chrome roda na aba do WhatsApp Web e troca mensagens com o servidor do MED.IA. A API oficial continua no sistema como alternativa; com as duas ligadas, os envios saem pelo WhatsApp Web.

## Como conectar (responsável ou administrador)
1. **Configurações › WhatsApp Web › Baixe a extensão** e descompacte em uma pasta fixa.
2. No Chrome, `chrome://extensions` › Modo do desenvolvedor › Carregar sem compactação › escolher a pasta.
3. Abrir (ou recarregar) o WhatsApp Web e entrar com o número da clínica.
4. Gerar o código em Configurações e digitar no ícone do MED.IA no Chrome. O código vale 10 minutos e uma vez.

Um computador por clínica basta; o resto da equipe usa só o MED.IA. Conectar outro computador derruba o anterior.

## O que muda em relação à API oficial
| | WhatsApp Web | API oficial |
|---|---|---|
| Precisa ficar aberto | Sim: Chrome com a aba do WhatsApp Web | Não |
| Janela de 24h e modelos aprovados | Não se aplicam | Sim |
| Mensagens mandadas pelo celular | Entram no histórico (só de quem já é contato) | Não entram |
| Campanhas | Texto livre, uma a cada 30 s, até 200 em 24 h | Modelo aprovado, em lotes de 50 |
| Risco de bloqueio do número | **Sim, não é oficial** | Baixo |

## Regras
- Só conversas individuais. Grupos, canais e status são ignorados. Todas as conversas individuais recebidas entram, inclusive particulares: use um número só da clínica.
- Foto, áudio e documento aparecem como aviso com a legenda; o arquivo fica no WhatsApp.
- Fechado: respostas ficam na fila até 12 horas. Ao reabrir, a extensão busca o que chegou (até 3 dias).
- Cada mensagem é entregue à extensão uma única vez. Sem confirmação em 3 minutos, aparece como falha, para não mandar duas vezes ao paciente.
- Se o número aberto não for o conectado, nada entra nem sai.
- Campanha criada para a API oficial (inclusive as de demonstração) nunca sai pelo WhatsApp Web. Campanhas do WhatsApp Web não usam o cron.

## Segurança
- A extensão recebe um token próprio; o banco guarda só o hash, que o navegador não consegue ler. Desconectar em Configurações corta o acesso na hora.
- A biblioteca usada na página ([WA-JS](https://github.com/wppconnect-team/wa-js), Apache-2.0, versão fixa) vem com telemetria e prévia de links em servidores de terceiros: as duas estão desligadas.

## Para quem mantém
- Código: `extension/` (extensão), `src/modules/whatsapp/{web,web-sync,channel}.ts`, rotas em `src/app/api/whatsapp/web/`, banco em `supabase/migrations/0007_whatsapp_web.sql`, teste em `supabase/tests/whatsapp_web.sql`.
- `npm run build` monta a extensão e o ZIP de download com o endereço do site (`NEXT_PUBLIC_SITE_URL` ou o domínio de produção da Vercel).
- Quando o WhatsApp Web muda por dentro, a conexão pode parar: atualize `@wppconnect/wa-js`, publique e peça às clínicas para baixar de novo. Publicada na Chrome Web Store, a atualização seria automática.
