# Requisitos funcionais e rastreabilidade

Requisito, onde está no código, critério de aceite e prova. Os nomes de teste são arquivos do repositório.

| RF | Requisito | Código | Critério de aceite | Prova |
|---|---|---|---|---|
| 001 | Consultar estado real de uma execução | `describeTask` | mostra travada mesmo com tarefa em desenvolvimento | diagnosis-text.builder.spec |
| 002 | Histórico cronológico | `TIMELINE_SQL` | eventos em ordem, sem chave interna | execution-health.integration.spec |
| 003 | Agente e tentativa responsáveis | `describeAgent`, `attempt` | agente, modelo e número da execução | diagnosis-text.builder.spec |
| 004 | Persistir perguntas | `human_decisions` | pergunta gravada ao bloquear | human-decisions.spec |
| 005 | Correlacionar respostas | `resolveAnswerTarget` | citação, código, única aberta; senão pergunta | human-decisions.spec |
| 006 | Retomar após resposta válida | `ProjectExecutionService.answer` | execução nova na fila com a resposta inteira | project-management.spec |
| 007 | Impedir retomada duplicada | `claimAnswer` atômico | duas respostas, uma execução | human-decisions.spec, integração |
| 008 | Recuperar estado após reinício | banco e outbox | pergunta continua aberta após `kill -9` | instância isolada |
| 009 | Detectar ausência de atividade | `last_heartbeat_at` | agente sem sinal vira interrompido | integração |
| 010 | Detectar ausência de progresso | `last_progress_at` | aviso único, sem interromper | execution-watchdog.service.spec |
| 011 | Identificar órfãs | `classifyExecution` | sem job além da tolerância | execution-watchdog.service.spec |
| 012 | Recuperar elegíveis | operação `recover` | volta à fila até 3 vezes | execution-watchdog.service.spec, instância isolada |
| 013 | Reconciliar NOUS e Trello | `releaseReadyTask`, condição `waiting_card` | cartão conferido libera; pendente aparece | project-management.spec |
| 014 | Diagnóstico pelo James | `diagnostico_operacional` | comando direto ou ferramenta | operational-queries.spec |
| 015 | Avaliar respostas | `ReplyReviewService` | só resposta informativa | reply-review.service.spec |
| 016 | Pedir investigação interna | `askAgain` | até 2 complementos | reply-review.service.spec |
| 017 | Verificar objetivo original | `goalSatisfied` | exige provedor de modelo; regras não avaliam conteúdo | argos.service.spec (dublê) |
| 018 | Detectar contradição | `applyReplyRules` | diz que roda e o registro nega | argos.service.spec |
| 019 | Evitar loops | rodadas, repetição, autor | para em 2 complementos | argos.service.spec, reply-review.service.spec |
| 020 | Histórico de avaliações | `argos_reviews` | lista de 7 dias | integração |
| 021 | Selecionar provedor | `ARGOS_PROVIDER` | regras, Claude ou Codex | argos.service.spec (dublê) |
| 022 | Argos desligado | `ARGOS_MODE=OFF` | nada é avaliado | argos.service.spec |
| 023 | Shadow | `SHADOW` | só grava | argos.service.spec, reply-review.service.spec |
| 024 | Sugestão | `SUGGEST` | avisa o dono sobre entrega | argos.service.spec |
| 025 | Revisão automática | `AUTO_REVIEW` | complemento antes de responder | reply-review.service.spec |
| 026 | Consumo por agente | `CostDimensionEnum.AGENT` | tabela por agente | integração |
| 027 | Consumo por tarefa e execução | `describeTaskConsumption` | por execução e agente | integração |
| 028 | Limites de orçamento | `findExceededBudget` | para no limite | argos.service.spec |
| 029 | Relatório consolidado | `describePeriod` | `relatório da madrugada` | operational-command.parser.spec |
| 030 | Isolamento de contas | `scope.isVisible`, `professional` | conteúdo profissional não vai a modelo de revisão | argos.service.spec |
| 031 | Auditoria das decisões | `human_decisions` | quem, quando, mensagem e execução | integração |
| 032 | Tarefas bloqueadas e causas | `describePendingDecisions` | com e sem pergunta registrada | sem teste próprio |
| 033 | Mensagem interna não é autorização | `trustApproval:false`, `validateArgosOutput` | ação da rodada extra é ignorada | reply-review.service.spec, argos.service.spec |
| 034 | Fato x hipótese | seções do diagnóstico | Confirmado, Pode ser, Sem informação | diagnosis-text.builder.spec |
| 035 | Desligamento independente | `ARGOS_MODE`, `EXECUTION_WATCHDOG_*` | cada um tem chave | argos.service.spec; vigia sem teste próprio |

## Acrescentados na investigação

| RF | Requisito | Prova |
|---|---|---|
| 036 | Resposta do dono chega inteira ao agente | human-decisions.spec |
| 037 | Resposta antiga gravada cortada não é executada | execution-watchdog.service.spec, instância isolada |
| 038 | Custo desconhecido aparece como indisponível | integração, diagnosis-text.builder.spec |
| 039 | Diagnóstico avisa tarefa de documentação aprovada como só leitura | diagnosis-text.builder.spec |
