# Diagnóstico da situação anterior

Base: `1f1a4f1`, lido no código e no banco (somente leitura) em 27/12/2026.

```mermaid
flowchart LR
  WA[WhatsApp] --> J[James]
  J --> A[Atlas]
  A --> PT[(project_tasks)]
  A --> OB[(integration_outbox)]
  OB --> T[Trello]
  T -->|cartão confirmado| Q[BullMQ]
  Q --> W[Supervisor, Developer, Reviewer, Documentation, Finalizer]
  W --> WS[(workflow_steps)]
  W --> AE[(agent_executions)]
  W --> WA
```

## Já funcionava

- `workflow_steps` guarda cada etapa concluída; etapa de escrita interrompida não é repetida (`UncertainStepError`).
- O BullMQ redistribui job preso quando o processo cai.
- A outbox tem chave de idempotência única.
- `agent_executions` registra tokens e custo por execução.

## Defeitos provados

| Defeito | Efeito | Situação |
|---|---|---|
| `releaseReadyTask` só aceitava tarefa `todo` | resposta criava execução que nunca entrava na fila | corrigido |
| Resposta do dono não chegava ao agente | o agente perguntava de novo | corrigido |
| Resposta cortada em 1500 caracteres, sem aviso | decisão executada pela metade | corrigido |
| `resume` fora da lista durável da outbox | retomada podia se perder em queda | corrigido |
| Pergunta existia só como texto no histórico | "Opção B" sem vínculo com a pergunta | corrigido |
| Estado olhava só a demanda principal | subtarefa parada não aparecia | corrigido |
| Falha sem métricas contava custo zero | custo subestimado (29 execuções) | corrigido |
| Nada detectava execução sem job | NOUS-045 parada sem aviso | corrigido (vigia) |
| Tarefa de documentação herda categoria só de leitura do pedido | grava arquivo e é recusada no fim | **avisado no diagnóstico; correção depende do dono** ([16](16-seguranca-e-permissoes.md)) |

## Consumo medido

24 h até 03:20 de 27/12: 25,45 milhões de tokens (21,53 de cache lido) e US$ 27,30 estimados; o Developer responde por 16,76 milhões e US$ 13,83. O total que aparecia no WhatsApp (9,41 milhões, US$ 10,90) somava só tarefas de projeto.
