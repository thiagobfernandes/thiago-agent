# Modelo de dados

Tudo aditivo. Migrações: `HumanDecisions2026122700000`, `ExecutionSignals2026122700001`, `ArgosReviews2026122700002`.

```mermaid
erDiagram
  project_tasks ||--o{ human_decisions : pergunta
  project_tasks ||--o{ execution_recoveries : recupera
  tasks ||--o{ execution_recoveries : execucao
  tasks ||--o{ agent_executions : roda
  agent_executions |o--o| argos_reviews : avalia
  human_decisions {
    uuid id PK
    uuid project_task_id
    uuid execution_task_id
    int question_version
    text question
    jsonb options
    text status
    text response
    text response_message_id
    uuid resumed_execution_task_id
  }
  execution_recoveries {
    uuid id PK
    uuid execution_task_id
    text action
    int attempt
    text reason
  }
  argos_reviews {
    uuid id PK
    text dedupe_key
    text subject_kind
    text budget_key
    text verdict
    int review_round
    numeric cost_usd
  }
  agent_executions {
    uuid id PK
    timestamptz last_heartbeat_at
    timestamptz last_progress_at
  }
```

As ligações são lógicas: não há chave estrangeira.

| Índice único | Garante |
|---|---|
| `human_decisions (project_task_id, question_version)` | uma pergunta por versão |
| `execution_recoveries (execution_task_id, action, attempt)` | uma recuperação por tentativa |
| `argos_reviews (dedupe_key)` | uma avaliação por conteúdo e rodada |

`agent_role_enum` e `agent_executions_agent_role_enum` ganham `argos`.

## Verificação
A estrutura de produção foi copiada, sem dados, para um Postgres descartável. Migrações (rodadas duas vezes) e `synchronize` atualizaram sem erro e sem diferença em relação às entidades.
