# Contratos e eventos

| Contrato | Módulo |
|---|---|
| `HumanDecisionRepositoryPort` | project-management |
| `ExecutionHealthRepositoryPort` | execution-health |
| `ArgosReviewRepositoryPort`, `ReviewProviderPort` | argos |
| `TaskQueuePort.findJobState` | tasks |

## Outbox (`target: task-queue`)

| Operação | Aceita | Quem emite |
|---|---|---|
| `enqueue` | execução `QUEUED` | cartão confirmado |
| `resume` | execução em pausa | retomada |
| `recover` | `QUEUED` ou `RUNNING` | vigia |

Avisos usam `target: owner`, com chaves `execution-health:<execução>:<ação>` e `argos:<chave>`.

## Parecer do Argos
`verdict`, `goalSatisfied`, `confidence`, `confirmedFacts`, `missingEvidence`, `contradictions`, `recommendedAction`, `followUpMessage`, `requiresHumanDecision`, `reasonSummary` (zod); `reviewRound` é preenchido pelo backend.

## Ferramenta do James
`diagnostico_operacional({ consulta, codigo?, dias?, dimensao? })`, só leitura, só na rodada do dono.

| Evento de log | Significado |
|---|---|
| `execution.recovered` | voltou à fila |
| `execution.escalated` | dono avisado |
| `argos.review.recorded` / `argos.review.failed` | parecer gravado / falha do revisor |

Pergunta, resposta e parecer não vão para o log.
