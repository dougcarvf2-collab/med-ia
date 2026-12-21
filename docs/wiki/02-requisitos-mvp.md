# Requisitos do MVP (rascunho para aprovação)

## Essenciais
| Requisito | Critério de aceite |
|---|---|
| Login e recuperação de senha | Usuário entra com e-mail/senha; recebe link de recuperação; sessão expira |
| Organizações e usuários | Super Admin cria organização; até 2 usuários no Start; papéis admin e atendente |
| Permissões e isolamento | Usuário nunca vê dado de outra organização (testado por consulta direta) |
| Contatos (CRM) | Criar, editar, buscar, filtrar por situação e etiqueta; histórico de eventos |
| WhatsApp oficial | Uma conexão Cloud API por conta; recebe e envia texto; status entregue/lido |
| Caixa de entrada | Pendentes, minhas, todas; atribuição e transferência; janela de 24h visível |
| Agenda básica | Criar horário ligado a contato; situações agendado/confirmado/faltou/concluído |
| Automações básicas | Modelos prontos: boas-vindas, fora do horário, confirmação e lembrete; podem ser pausadas |
| Painel | Pendentes, horários do dia, novos contatos, indicadores básicos |
| Super Admin | Criar, suspender e gerenciar contas |
| SDR IA inicial | **Depende da decisão pendente nº 1** |

## Importantes (após a primeira versão)
Relatórios por período; modelos de mensagem editáveis pela clínica; notas internas na conversa; anexos e áudio.

## Futuros
Vários números por médico, agendas externas, construtor visual de automações, app nativo, IA avançada, MED.IA SDR.

## Fluxos essenciais (ponta a ponta)
1. **Mensagem nova:** paciente escreve → webhook → contato criado ou encontrado → conversa aparece como pendente → atendente responde.
2. **Agendamento:** na conversa → Agendar → horário criado → confirmação automática enviada → resposta atualiza a situação.
3. **Transferência:** atendente ou SDR IA transfere → conversa muda de responsável → histórico registra.
4. **Fora do horário:** mensagem fora do expediente → resposta institucional → fica pendente para o próximo turno.
5. **Gestão da conta:** Super Admin cria a organização → convida o médico → médico conecta o WhatsApp e define horários.
