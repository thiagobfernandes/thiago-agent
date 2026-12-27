# Estados

`project_tasks.status` e `tasks.status` não mudaram. A novidade é a **condição**, calculada a cada consulta a partir da execução, do job na fila e dos sinais do agente (`execution-condition.classifier.ts`). Ela não é gravada.

| Condição | Quando | Ação do vigia |
|---|---|---|
| `not_started` | sem execução | nenhuma |
| `waiting_approval` | plano sem aprovação | nenhuma |
| `waiting_human` | tarefa bloqueada | nenhuma |
| `waiting_card` | cartão ainda não confirmado | nenhuma |
| `waiting_queue` | job aguardando, dentro da tolerância ou fila ilegível | nenhuma |
| `starting` | job ativo, execução ainda não iniciada | nenhuma |
| `working` | sinal recente | nenhuma |
| `paused` | iniciada, com nova tentativa agendada | nenhuma |
| `no_progress` | sem avanço além do limite do papel | avisa uma vez |
| `orphan` | aberta, sem job e sem sinal | recoloca ou avisa |
| `answer_incomplete` | resposta antiga cortada | pede reenvio |
| `inconsistent` | execução encerrada, tarefa ainda em andamento | avisa uma vez |
| `finished` | concluída ou cancelada | nenhuma |

```mermaid
stateDiagram-v2
  [*] --> waiting_card
  waiting_card --> waiting_queue: cartão confirmado
  waiting_queue --> starting: worker pegou o job
  starting --> working
  working --> paused: falha temporária
  paused --> working
  working --> no_progress: sem avanço
  no_progress --> working: voltou a avançar
  waiting_queue --> orphan: job sumiu
  working --> orphan: processo caiu
  orphan --> waiting_queue: recover, até 3 vezes
  working --> waiting_human: pergunta ao dono
  waiting_human --> waiting_card: resposta aceita
  working --> finished
```

## Decisão humana

```mermaid
stateDiagram-v2
  [*] --> pending: execução parou com pergunta
  pending --> answered: resposta reservada
  answered --> resumed: execução nova começou
  pending --> superseded: cancelada, retomada ou outra pergunta
  resumed --> [*]
  superseded --> [*]
```
