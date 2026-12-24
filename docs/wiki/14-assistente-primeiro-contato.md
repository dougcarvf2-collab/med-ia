# Assistente virtual: recepção e dúvidas (24/12/2026)

Nasce **desligada** e, ao ligar, em modo **Sugerir**. Responsável e administrador configuram em **Assistente**, no menu lateral.

## Como responde
- **Sugerir** (padrão): escreve a resposta em cerca de 15 segundos e espera. No Atendimento, a equipe envia, muda antes de enviar ou descarta. Nada sai sem alguém aprovar, nem o texto de urgência. A lista mostra "Sugestão pronta".
- **Automático:** envia sozinha. No horário da equipe espera 3 minutos (ajustável); fora dele, cerca de 20 segundos.
- Se a equipe responder antes, por aqui ou pelo celular, a sugestão perde a validade.

## Quem atende
- **Todos os contatos** (padrão), inclusive a agenda do celular e quem responde a uma campanha. Depois que alguém da equipe escreve ou assume, ela só volta após 8 horas sem ninguém escrever (ajustável).
- **Só quem escreve pela primeira vez:** ninguém da equipe escreveu antes, sem responsável e fora da agenda do celular.
- Só mensagens recebidas depois de ligada e nas últimas 6 horas. Quem pediu para não receber mensagens fica de fora.
- **Parar**, na conversa, deixa a pessoa de fora até alguém clicar em **Ligar de novo**.

## O que faz
Tira dúvidas com as informações e as **perguntas e respostas** cadastradas (até 60), anota pedido de horário com preferência de dia e deixa um resumo. Não marca horário (Entrega 2). O que ela não soube vai para **Perguntas sem resposta**: responder ali já cadastra.

## Quando passa para a equipe
Pedido de falar com alguém; reclamação; assunto de saúde; urgência; falta de informação; pedido de horário completo; 8 respostas; 3 falhas seguidas; limite mensal. Depois do prazo de volta, uma mensagem nova começa outro atendimento.

## Resultado (30 dias)
Atendimento: começa na primeira resposta enviada. **Resolvida sem a equipe:** não teve motivo para passar e ninguém da equipe escreveu nas 24 horas seguintes. Conversa que a equipe deixou sem resposta também conta como resolvida.

## Segurança
- Assunto de saúde e urgência recebem **texto fixo** (`FIXED` em `first-contact.ts`), nunca texto da IA. Sinais claros de urgência são reconhecidos por palavras, sem chamar a IA.
- O que vai para a Anthropic: as mensagens dos últimos 3 dias da conversa (até 20), o nome da clínica, as informações e as perguntas cadastradas. O telefone e o nome salvo no contato não vão. O aviso de privacidade da clínica precisa citar isso.
- A resposta só é gravada se nada mudou enquanto era escrita (`finish_ai_reply`).

## Custo
Modelo `claude-haiku-5-5`, esforço baixo, até 2.000 tokens por resposta. Cada chamada fica em `ai_usage`, por agente e clínica. Na tabela da Anthropic de 23/12/2026 (US$ 0,10 e US$ 0,50 por milhão de tokens), uma resposta com 1.500 tokens de entrada e 300 de saída custa US$ 0,0003. Sugestão descartada também é cobrada. Agente registrado: `recepcao` (recepção e dúvidas em uma chamada só).

## Ligar
1. Crie a chave em platform.claude.com e cadastre na Vercel como `ANTHROPIC_API_KEY`. Nunca no repositório nem em conversas.
2. Publique de novo, preencha as informações da clínica e ligue.

Código: `src/modules/ai-engine/`. Quem acorda a assistente é a troca de mensagens com o WhatsApp (`syncExtension`), depois da resposta. Banco: `0010_conversas_agendamento_assistente.sql`, teste `supabase/tests/conversas_agendamento_assistente.sql`; e `0012_recepcao_e_duvidas.sql`, teste `supabase/tests/recepcao_e_duvidas.sql`.
