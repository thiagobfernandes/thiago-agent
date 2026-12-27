# Checkpoints e recuperação

Não foi criado mecanismo novo de checkpoint: `workflow_steps` já guarda cada etapa. O que faltava era alguém recolocar a execução na fila.

| Situação | O que acontece |
|---|---|
| Processo cai com job ativo | o BullMQ redistribui o job; o journal pula etapas concluídas |
| Execução criada, job nunca enfileirado | vigia grava `requeued` e enfileira `recover` |
| Etapa só de leitura interrompida | é refeita |
| Etapa de escrita interrompida | `UncertainStepError`: para e avisa o dono |
| Execução avulsa (sem projeto) já iniciada | mesma proteção: para e avisa |
| Aprovação que não confere mais | tarefa bloqueada, sem chamar modelo |
| Queda antes de despachar a outbox | `enqueue`, `resume` e `recover` são duráveis |

```mermaid
sequenceDiagram
  participant V as Vigia
  participant B as Postgres
  participant F as BullMQ
  participant O as Outbox
  V->>B: execuções abertas
  V->>F: estado do job
  F-->>V: não existe
  V->>B: grava requeued, tentativa 1 (única)
  V->>O: recover, na mesma transação
  O->>F: recria o job com o mesmo id
  F->>B: execução confere cartão e aprovação antes de rodar
```

O job usa o id da execução, então dois `recover` não criam dois jobs.

## Verificado na instância isolada (porta 3100, dados sintéticos, modelo apontado para endereço morto)

- Órfã de projeto: recolocada em segundos, uma única vez. Parou na conferência de aprovação, porque o dado sintético não tinha uma válida.
- Resposta cortada: não executada, aviso registrado.
- `kill -9`: processo voltou pelo pm2; a pergunta continuou pendente; a execução avulsa já iniciada foi parada por segurança.
- Órfã avulsa ainda não iniciada: recolocada; o Supervisor abriu a execução com sinal de vida e falhou no login falso.

Não verificado ali: tarefa de projeto recuperada indo até o fim com modelo real.
