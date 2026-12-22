# NOUS · Medição de custo, latência e retrabalho (RM-020)

Relatório somente leitura por janela de tempo, agregado por demanda, revisão aprovada, job (execução da task), agente, modelo e rodada.

## Como rodar

```bash
npm run build
npm run costs:report -- --from=2026-12-01 --to=2026-12-08   # [from, to) em UTC; sem argumentos: últimos 7 dias
npm run agents:check-max-turns -- 15                       # conferência do maxTurns do SDK com API falsa (sem custo)
```

- O relatório usa as variáveis `DB_*` do ambiente.
- Ele abre uma transação `READ ONLY`, roda seis consultas em sequência e termina em rollback.
- A saída é JSON: `conversation`, `technical`, `reconciliation`, `indicators`, `demands`, `jobs`, `agents` e `turnLimits`.
- As consultas estão em `src/modules/project-management/infrastructure/reports/demand-cost-report.sql.ts` e podem ser copiadas para o `psql` com `$1`/`$2` trocados pelas datas.

## Definições

| Campo | Regra |
|---|---|
| Amostra | Execuções de agente com `started_at` em `[from, to)`. |
| Conversa × técnico | Execução sem `task_id` (James, especialistas, resumidor, Atlas na conversa) é tráfego conversacional. Com `task_id`, é execução técnica. |
| Demanda e revisão | O job pertence à demanda cujo `project_tasks.execution_task_ids` o cita, uma vez só (`DISTINCT ON`), mesmo que uma subtarefa repita o id. A revisão é a última aprovada até a criação do job. Job da API não tem demanda. |
| Rodada | Ordem da execução do mesmo agente no mesmo job. |
| Retorno do Reviewer | Developer que roda logo depois de um Reviewer no mesmo job. Uma nova tentativa depois de falha não conta. |
| Custo conhecido | `estimated_cost_usd` das execuções terminadas com métricas. |
| Custo desconhecido | Contado à parte, nunca como zero. Casos: <ul><li>execução aberta ou interrompida sem métricas;</li><li>Codex (`costAvailable=false`);</li><li>sessão retomada sem a execução anterior para descontar.</li></ul> |
| Sessão retomada | O SDK informa custo e tokens acumulados da sessão. Vale só a diferença para a execução anterior da mesma `session_id`. Hoje nenhum fluxo retoma sessão, mas a regra protege a soma quando isso mudar. |
| Novas tentativas da API | Eventos `API_RETRY` agregados por execução antes do JOIN, para nenhum custo ser multiplicado. |
| Parada por orçamento | `error_max_budget_usd` no erro ou no `resultSubtype`. |
| Custo por tarefa concluída | Custo conhecido de todos os jobs da amostra, inclusive falhas e retrabalho, dividido pelos jobs `COMPLETED`. O relatório também mostra o custo dos concluídos e o dos incompletos separadamente. |
| Duração | `tasks.finished_at - started_at` dos jobs terminados (p50 e p90). Por agente: `duration_ms` (p50 e p90). |
| Chamadas por mensagem | Execuções conversacionais divididas pelas mensagens `REQUESTER` da janela. |
| Reconciliação | Soma dos jobs = total técnico da amostra (tolerância de US$ 0,0001). |

## Como comparar janelas

- Use janelas da mesma duração que começam no mesmo dia da semana, por exemplo duas segundas a segundas.
- A mudança a avaliar fica fora das duas: uma janela antes do deploy, outra depois.
- Compare por classe de trabalho:
  - `agents` separa agente, modelo e conversa;
  - `jobs` traz status, rodadas e retornos.
- Não compare totais quando a quantidade de jobs ou o perfil de tarefas mudou muito. Prefira custo por tarefa concluída, retornos por job e p90 de duração.
- Leia o custo desconhecido antes de concluir: com muitas execuções no Codex ou interrompidas, o total conhecido subestima o gasto.
- Registre o resultado observado mesmo quando não houver economia.

### Revisão e verificação (RM-023)

Para ver se menos rodadas de revisão vieram com perda de cobertura, compare por job de código:

- `reviewerReturns` (retornos do Reviewer ao Developer) e custo por job concluído;
- regressões: jobs reabertos ou com nova revisão aprovada depois da conclusão (`revision`), e pendências deixadas na mensagem final;
- `skills`: quantas execuções do Developer abriram `receiving-code-review` e `verification-before-completion`.

A situação da verificação (validada, com falha, incompleta) aparece no aviso da mensagem final e no `developerReport` do diário do workflow (`workflow_steps`). O relatório de custo ainda não a agrega, então use uma consulta manual por enquanto. Não conclua nada com menos de 10 jobs de código por janela.

## Limite de turnos do Supervisor (passo 4)

| Hipótese | Resultado |
|---|---|
| O SDK ignora `maxTurns` | **Não confirmada.** Com o SDK instalado (0.3.341) e uma API falsa local que sempre pede ferramenta, `maxTurns: 3` fez 3 chamadas e `maxTurns: 15` fez 15 (`scripts/sdk-max-turns-check.mjs`). Nos dois casos o SDK parou com `error_max_turns`. |
| O SDK conta turnos de outro jeito | **Confirmada em parte.** No corte, `num_turns` vem como `maxTurns + 1` (16 para limite 15). O relatório aceita esse +1. |
| O runtime não envia o limite | **Não confirmada.** `claude-agent-sdk.runtime.spec.ts` prova que o `maxTurns` da definição vai para o SDK e para `agent_executions.metadata.maxTurns`. |
| Execuções antigas com limite maior | **A conferir no banco real.** `turnLimits` agrupa por agente e pelo `maxTurns` gravado em cada execução. `overLimit` conta execuções com `turns > maxTurns + 1`. Um p90 de 35 com limite 15 só se explica se as execuções da amostra forem anteriores ao PR #6 ou se `overLimit` for maior que zero. |

O relatório não foi rodado no banco real: a instrução foi não mexer no banco. O próximo passo é rodar `npm run costs:report` nas janelas antes e depois do PR #6 e ler `turnLimits` do Supervisor.

## Conjunto sintético

Fica em `demand-cost.report.integration.spec.ts`. Roda num Postgres descartável, num esquema próprio criado e apagado pelo teste.

| Caso | O que prova |
|---|---|
| ORB-1, revisão 1 | <ul><li>Duas rodadas de Developer e Reviewer, com um retorno.</li><li>A segunda rodada lê 90 mil tokens do cache.</li><li>Duas novas tentativas da API e quatro eventos de ferramenta não multiplicam o custo.</li><li>Uma subtarefa cita o mesmo job e o custo não dobra.</li></ul> |
| ORB-3, revisão 2 | <ul><li>Uma falha sem métricas conta como custo desconhecido.</li><li>Uma parada por orçamento fica com custo conhecido.</li><li>O job falhou e conta como incompleto.</li></ul> |
| Job da API | <ul><li>Sessão retomada: 0,40 e depois 0,70 acumulado contam 0,70, não 1,10.</li><li>Developer no Codex fica com custo desconhecido.</li></ul> |
| Conversa | Três chamadas para duas mensagens do dono dão 1,5 chamada por mensagem. A execução fora da janela fica de fora. |
| Nova rodada | Um Reviewer (0,05) e um Developer (0,25) a mais aumentam o job e o total técnico em exatamente 0,30. Os retornos vão a 2 e a reconciliação continua batendo. |
| Turnos | Supervisor com limite 15 e 16 turnos não estoura. Com limite 20 e 35 turnos, estoura. |

A "execução em cache" do roadmap aparece de dois jeitos:
- leitura do cache de prompt (`cache_read_input_tokens`, separada dos tokens de entrada);
- etapa reaproveitada do diário (`workflow_steps`) na retomada, que não cria execução nova e por isso não soma custo.

O CLI também rodou contra um Postgres descartável, com uma execução sintética, e a reconciliação bateu.

## Limitações

- O custo é a estimativa do SDK (`total_cost_usd`), não a fatura.
- O Codex não informa USD.
- A revisão é deduzida pela data de aprovação. Jobs criados antes de `plan_revisions` ficam sem revisão.
- Etapas reaproveitadas do diário não deixam rastro de custo. É correto, porque não chamaram o modelo, mas elas também não aparecem como "economia".
