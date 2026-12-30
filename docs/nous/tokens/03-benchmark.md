# Token Optimization & Model Routing · Benchmark e critérios de aceite

## Linha de base

Dezembro de 2026 (`00-diagnostico.md`): 138 jobs técnicos, US$ 2,40 por job concluído, 31 retornos do Reviewer, Developer com 1,02 M de cache read por execução. Ela serve para comparar janelas. Para afirmar que uma mudança economizou, vale a bateria abaixo.

## Bateria

Oito demandas sintéticas, num repositório fixo (snapshot de um projeto pessoal ou um repositório público de exemplo, **nunca** um projeto profissional), cada uma rodada em dois modos:

- **original**: todas as flags da tabela de `02-arquitetura-e-decisoes.md` nos valores de hoje;
- **otimizado**: as flags da fase em teste ligadas.

| # | Classe | Demanda (fixa e versionada em `evals/datasets/token-bench.v1.json`) | Critério de qualidade (definido antes) |
|---|---|---|---|
| B1 | Análise de repositório | Mapear os módulos e as dependências de um diretório | Lista conferida contra a verdade tirada da AST |
| B2 | Funcionalidade | Endpoint com caso de uso, DTO e teste | Testes da bateria passam, regras 00–04 respeitadas |
| B3 | Correção de bug | Bug plantado com teste que falha | O teste passa e nenhum outro quebra |
| B4 | Revisão de código | Diff com 3 defeitos plantados | Defeitos encontrados (recall) e falsos positivos |
| B5 | Documentação | Atualizar o README depois de uma mudança | Seções corretas, sem invenção |
| B6 | Planejamento | Plano do Atlas para uma feature média | Critérios verificáveis e repositórios certos |
| B7 | Análise de logs | Log de 5.000 linhas com 2 falhas | As duas causas encontradas |
| B8 | Multiagente | Pedido completo Supervisor → Developer → Reviewer → Documentation | B2 + B4 juntos, retrabalho contado |

## Métricas por rodada

| Métrica | Fonte | Real ou estimado |
|---|---|---|
| Input, output, cache read e cache write por modelo | `agent_executions.metadata.modelUsage` | Real (SDK) |
| Custo | `estimated_cost_usd` | Estimado (preço de API) |
| Chamadas de modelo e turnos | `agent_executions`, `turns` | Real |
| Tokens do modelo auxiliar | Execuções do Bulk Reader delegado | Real, **somado** ao total |
| Tokens evitados | Medidor: tamanho original − entregue ao modelo | Estimado (4 caracteres por token, ou `countTokens` quando houver API) |
| Tempo | `tasks.started_at`/`finished_at` | Real |
| Qualidade | Critério de cada demanda, pontuado por script quando possível e por revisão humana do dono no resto | — |
| Sucesso e retrabalho | Status do job, retornos do Reviewer | Real |

## Protocolo

- Pelo menos **3 repetições** por demanda e por modo (`EVAL_REPEATS=3`), porque o modelo varia.
- Teto de gasto por rodada da bateria em `EVAL_MAX_USD`, como nos outros evals.
- Comparar mediana e pior caso. Uma melhora menor que a variação entre repetições não conta.
- Os tokens do auxiliar e do backend entram no lado "otimizado" (RNF-05).
- Registrar o resultado mesmo sem economia.

## Metas experimentais (hipóteses, não promessas)

| Meta | Como verificar |
|---|---|
| −30% a −50% de tokens ponderados por preço no total | Soma de B1 a B8, otimizado × original, com o auxiliar incluído |
| −70% a −90% dos tokens do modelo principal em leitura massiva | B1 e B7 |
| Qualidade preservada | Nenhuma demanda com pontuação abaixo do original além da variação |
| Nenhuma regressão de segurança | Suíte de hooks (`*.hook.spec.ts`) e cenários `test/scenarios/` sem mudança de resultado |

Sem a bateria rodada, nenhuma meta é declarada atingida (RN-07).

## Validação contínua em produção

Depois de cada fase ligada, comparar duas janelas de 7 dias com `npm run costs:report`, pelas regras de `docs/nous/medicao-custo.md`: custo por job concluído, retornos por job, p90 de duração e custo desconhecido.
