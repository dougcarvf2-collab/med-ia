# LGPD e segurança do acesso (etapa 2, 24/12/2026)

A clínica é a controladora dos dados e o MED.IA, o operador. O MED.IA não é prontuário. Termos, contrato e plano de incidente estão em um documento à parte, para o advogado revisar antes do uso.

## Login em duas etapas
- Opcional para todos em **Segurança do acesso** (menu do nome), com até 3 aparelhos. O admin master pode torná-lo obrigatório para admin master, Alpha e responsável em **Administração › Código do celular no login**. Começa desligado (`platform_settings`, migração 0018).
- Desligar não remove aparelhos: quem cadastrou um segue digitando o código até removê-lo.
- O site só abre telas com dados com `mfa` em `ok` (`requireLogin`, em `src/core/auth/session.ts`). No banco, `mfa_ok()` faz o mesmo para quem já cadastrou um aparelho, mesmo falando direto com a API.
- **Perdeu o celular:** quem administra usa "Tirar código do login" em Equipe; o admin master, em Administração › clínica. Cada retirada fica registrada. Se for o único admin master, tire o fator em Supabase › Authentication › Users.
- Senha nova é comparada com vazamentos conhecidos (Have I Been Pwned, gratuito). Só saem 5 caracteres do código da senha; se o serviço não responder em 3 segundos, a troca segue.

## Pedidos do paciente
| Pedido | Onde | O que acontece |
|---|---|---|
| Cópia dos dados | Ficha › Baixar cópia (responsável, Administrador, Alpha) | Arquivo HTML com cadastro, horários, mensagens e histórico; registrado como `contact.exported` |
| Exclusão | Ficha › Marcar exclusão | Acontece depois de 7 dias. Até lá, nada automático é enviado e dá para cancelar |
| Parar envios | Resposta SAIR ou ficha › Campanhas | Vale na hora |

Depois da exclusão resta um código do número, sem nome nem telefone, para a agenda e as etiquetas do celular não recadastrarem a pessoa. Se ela escrever de novo, volta como contato novo. O que está no celular da clínica não é apagado.

## Prazo de guarda
Configurações › Privacidade dos pacientes: 6 meses, 1, 2 ou 5 anos, ou sem prazo (padrão). Começa a valer 7 dias depois de salvar. Apaga mensagens e conversas vazias; contatos e horários ficam. Ler o QR code de novo não traz de volta o que passou do prazo.

## Conversa apagada pela equipe
Em Atendimento, responsável e administrador podem apagar uma conversa na hora (veja [Atendimento](09-whatsapp-atendimento.md)). Resta só um código de cada mensagem, sem texto nem telefone, para o celular não trazê-la de volta. Não substitui a exclusão do contato.

## Limpeza
`purge_expired_data()` roda de hora em hora pelo `pg_cron` do Supabase (tarefa `medai-limpeza`). Conferir: `select * from cron.job_run_details order by start_time desc limit 5`.

## Página de privacidade
`/privacidade`, aberta a todos. Empresa, encarregado e e-mail vêm de `PRIVACY_COMPANY`, `PRIVACY_OFFICER` e `PRIVACY_EMAIL` na Vercel. Mudou fornecedor, dado coletado ou prazo: atualize o texto e a data.

## Onde fica
Banco: `supabase/migrations/0017_lgpd.sql`; teste: `supabase/tests/lgpd.sql`. Código: `src/core/privacy`, `src/core/auth/mfa*` e `src/app/seguranca`.
