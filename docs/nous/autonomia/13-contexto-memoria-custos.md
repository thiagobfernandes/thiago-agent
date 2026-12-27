# Contexto e custos

## Contexto
- A execução retomada recebe só as decisões da tarefa, não a conversa inteira.
- Consultas operacionais e vigia não usam modelo.
- O Argos recebe pedido, resposta e evidência, com corte explícito.
- Memória do James e RAG não mudaram.

## Custos
`consumo de hoje`, `consumo da semana por <dimensão>` e `quanto custou a <código>`.

| Dimensão | Fonte |
|---|---|
| conta, operação | `agent_executions.metadata` (sem registro: "não registrada") |
| projeto, demanda, tarefa, execução | ligação com `project_tasks` |
| agente, provedor, modelo | `agent_executions` |
| período | `since` da consulta |
| Argos | aparece como agente `argos`; o gasto por revisão está em `argos_reviews.cost_usd` |
| ferramenta | só quantidade de chamadas; custo **não é medido** |

- Falha sem métricas grava `costAvailable:false` e aparece como "custo indisponível". Linhas antigas com falha e zero tokens também.
- O valor é estimativa do SDK, não cobrança.
- Conversas sem projeto ficam numa linha própria, sem rateio.

O relatório traz execuções encerradas, entregas, retrabalho e espera média pelo dono. Tempo total sem avanço não é acumulado; só o atual é calculado.
