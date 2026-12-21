# CLAUDE.md — Regras permanentes do projeto MED.IA

Leia antes de qualquer tarefa. Contexto em `MED_IA_PROJECT_CONTEXT.md`, arquitetura em `MED_IA_ARCHITECTURE.md`, etapas em `MED_IA_ROADMAP.md`, processo em `docs/wiki/`.

## Preservação
É proibido, sem autorização explícita: reconstruir o projeto do zero; apagar arquivos; sobrescrever funcionalidades aprovadas; remover componentes; alterar módulos não relacionados; trocar tecnologias; executar comandos destrutivos.

## Desenvolvimento incremental
Antes de alterar: identificar o arquivo, analisar o contexto, verificar dependências, identificar impactos, propor a alteração mínima.
Depois de alterar: executar os testes relacionados, verificar regressões, atualizar a documentação, registrar em `MED_IA_CHANGELOG.md`.

## Fluxo de toda etapa
Análise → Planejamento → Autorização → Implementação → Testes → Documentação → Aprovação.
Executar só a etapa autorizada. Não avançar automaticamente. Não implementar recurso futuro só porque a arquitetura permite.

## Economia
- Tokens: ler só os arquivos necessários; não reescrever arquivos inteiros; não duplicar documentação; respostas objetivas.
- Infraestrutura: paginação, consultas eficientes, carregamento sob demanda, cache quando fizer sentido, processamento assíncrono para tarefas longas, sem serviços externos desnecessários.
- IA (AI Engine): modelo proporcional à tarefa, contexto limitado, resumo em vez de histórico completo, limite de tokens, consumo registrado por agente e organização, agente desativável. Economia nunca compromete segurança ou informação essencial.

## Limites do produto
- Automação e SDR IA tratam só de assuntos administrativos. Nunca diagnosticar, prescrever ou decidir clinicamente; situações clínicas vão para o profissional responsável.
- O CRM é de relacionamento, não prontuário.
- Dados isolados por organização, controle de acesso no servidor, credenciais nunca no cliente nem no repositório.

## Design
Seguir o Design System MED.IA (tokens em `docs/wiki/03-design-system.md`). Não criar componente novo se outro já cumpre a função. Não mudar o design system inteiro por uma alteração local.

## Relatório de entrega (ao fim de cada etapa)
ETAPA · STATUS (concluída, parcial, bloqueada) · ENTREGAS · ARQUIVOS CRIADOS · ARQUIVOS ALTERADOS · PRESERVAÇÃO · TESTES (só os executados) · CONSUMO · PENDÊNCIAS · PRÓXIMO PASSO.
Nunca declarar testes, implementações ou aprovações que não aconteceram.
