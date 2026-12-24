# Campanhas (21/12/2026)

Disparo de uma mensagem de **modelo aprovado pela Meta** para um grupo de contatos. Menu **Campanhas** (só responsável e administradores).

## Como funciona
1. **Nova campanha:** nome, modelo (nome exato cadastrado no WhatsApp Manager e idioma), texto do modelo (para prévia e histórico; `{{1}}` = primeiro nome), público (situações e/ou etiquetas) e, se quiser, data e hora.
2. Sem data, fica como **Rascunho**; com data, **Agendada**. "Disparar agora" começa na hora.
3. No início do envio o sistema tira a "foto" do público (destinatários) e envia em lotes de 50. A página mostra enviadas, entregues, lidas e falhas por contato (avisos de entrega e leitura chegam pelo webhook).
4. Cada mensagem enviada fica no histórico de conversa do contato.

## Regras e proteção
- Fora da janela de 24h o WhatsApp só aceita modelos aprovados; por isso a campanha não envia texto livre.
- **Descadastro:** quem responde SAIR, PARAR, PARE, DESCADASTRAR ou "não quero receber" deixa de receber campanhas; a equipe também marca na ficha do contato. Fica registrado no histórico. "Cancelar" não conta, porque quase sempre é sobre a consulta. Se o contato for excluído e voltar, o pedido continua valendo.
- Envie só para quem autorizou (LGPD e política da Meta). Só assuntos administrativos.
- Banco: `supabase/migrations/0006_campaigns.sql` (RLS: só owner/admin veem e criam; destinatários e contadores só o servidor altera). Teste: `supabase/tests/campaigns.sql`.

## Pelo WhatsApp Web
Texto livre, uma mensagem a cada 30 a 60 segundos (intervalo variável), até 200 por dia e, por padrão, só das 8h às 20h de Brasília. O público pode vir das etiquetas do celular quando a conexão é pelo servidor (página 13). Não depende do agendador abaixo.

## Agendador
Campanhas agendadas e lotes seguintes saem quando a rota `GET /api/campanhas/executar` é chamada com `Authorization: Bearer <CRON_SECRET>`. Configure `CRON_SECRET` na Vercel e um serviço de cron chamando a cada 5 a 15 minutos (o cron da Vercel no plano gratuito roda só uma vez por dia). Sem isso, use "Disparar agora" e "Enviar próximo lote".

## Demonstração
`supabase/seed/demo_campanhas.sql`: uma concluída (7 pacientes, 6 enviadas, 1 falha), uma agendada para 28/12 e um rascunho, todas com modelo `demo_*`. Se um WhatsApp real for conectado, cancele ou apague a agendada de demonstração antes de ligar o agendador.
