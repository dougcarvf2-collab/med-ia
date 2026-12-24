# Assistente virtual do primeiro contato (24/12/2026)

Nasce **desligada**. Responsável e administrador ligam em **Configurações › Assistente virtual (IA)**.

## Quando responde
- Só no primeiro contato: ninguém da equipe escreveu para a pessoa antes, pelo MED.IA ou pelo celular, e a conversa está aberta e sem responsável.
- Só mensagens recebidas depois de ligada e nas últimas 6 horas. Quem pediu para não receber mensagens fica de fora.
- No horário da equipe espera 3 minutos (ajustável); fora dele, cerca de 20 segundos.

- Quem veio da agenda do celular não é primeiro contato: fica para a equipe.

## O que faz
Apresenta-se como assistente virtual, pergunta nome, motivo e preferência de dia, tira dúvidas só com as informações cadastradas e deixa um resumo na conversa. Não marca horário.

## Quando para
Equipe escreveu ou assumiu; botão **Parar** na conversa; pedido de falar com alguém; reclamação; assunto de saúde; falta de informação; 8 respostas; 3 falhas seguidas; limite mensal.

## Segurança
- Assunto de saúde e urgência recebem **texto fixo** (`FIXED` em `first-contact.ts`), nunca texto da IA. Sinais claros de urgência são reconhecidos por palavras, sem chamar a IA.
- O que vai para a Anthropic: as últimas 20 mensagens da conversa, o nome da clínica e as informações cadastradas. O telefone não vai. O aviso de privacidade da clínica precisa citar isso.
- A resposta só é gravada se nada mudou enquanto era escrita (`finish_ai_reply`).

## Custo
Modelo `claude-haiku-5-5`, esforço baixo, até 2.000 tokens por resposta. Cada chamada fica em `ai_usage`, por agente e clínica. Na tabela da Anthropic de 23/12/2026 (US$ 0,10 e US$ 0,50 por milhão de tokens), uma resposta com 1.500 tokens de entrada e 300 de saída custa US$ 0,0003.

## Ligar
1. Crie a chave em platform.claude.com e cadastre na Vercel como `ANTHROPIC_API_KEY`. Nunca no repositório nem em conversas.
2. Publique de novo, preencha as informações da clínica e ligue.

Código: `src/modules/ai-engine/`. Quem acorda a assistente é a troca de mensagens com o WhatsApp (`syncExtension`), depois da resposta. Banco: `0010_conversas_agendamento_assistente.sql`, teste `supabase/tests/conversas_agendamento_assistente.sql`.
