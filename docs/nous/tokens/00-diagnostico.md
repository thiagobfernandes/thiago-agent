# Token Optimization & Model Routing · Fase 0: diagnóstico

Data: 30/12/2026. Revisão analisada: `ed8d383` (`main`). SDK instalado: `@anthropic-ai/claude-agent-sdk` 0.3.341.

Este é o primeiro diagnóstico do NOUS feito com dados reais. RM-020, RM-021 e RM-022 deixaram as ferramentas de medição e as mudanças prontas, mas foram validadas só offline. A demanda anterior com o mesmo tema (NOUS-056, 057 e 058) foi criada e cancelada hoje sem execução, então não há duplicidade ativa. Este diagnóstico e o roadmap `docs/roadmaps/2026-12-30-otimizacao-de-tokens.md` substituem aquela demanda.

O repositório é público. Os números abaixo são agregados por agente e por modelo, sem nome de projeto, cliente, conversa ou arquivo.

## 1. Como os dados foram obtidos

| Fonte | Como | Efeito |
|---|---|---|
| `npm run costs:report -- --from=2026-11-30 --to=2026-12-31` | Relatório do RM-020 (transação `READ ONLY` + rollback) | Nenhum |
| Consultas em `agent_executions` e `agent_execution_events` | Script avulso, também `READ ONLY` + rollback, fora do repositório | Nenhum |
| Preços | Página oficial de preços da Anthropic (30/12/2026) | — |
| Contrato de hooks | `node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts` da versão instalada | — |

**Real × estimado.** Tokens e `total_cost_usd` vêm do SDK, que informa o que a API devolveu. O custo é a **estimativa do SDK a preço de API**. As contas pessoal e de trabalho rodam por login (`CLAUDE_CONFIG_DIR`), ou seja, por assinatura: o dólar não é a fatura, e o limite real é a cota da assinatura (`claude-quota.ts`, `AgentUsageLimitError`). Economizar tokens aqui é **ganhar capacidade dentro da cota**, além de reduzir custo onde houver uso por API.

Amostra: 1.280 execuções de agente entre 16/12 e 30/12/2026 (a telemetria começa em 16/12).

## 2. Para onde vão os tokens

### 2.1 Total

| Tráfego | Execuções | Custo conhecido | Input | Output | Cache read | Cache write |
|---|---|---|---|---|---|---|
| Técnico (com `task_id`) | 666 | **US$ 300,05** | 4,1 M | 4,4 M | **261,3 M** | 20,7 M |
| Conversa (James, Atlas, especialistas) | 614 | US$ 38,36 | 4,8 M | 1,3 M | 19,9 M | 7,4 M |

- 138 jobs técnicos, 125 concluídos. Custo por job concluído: US$ 2,40. O custo dos incompletos (US$ 43,43) entra na conta.
- 31 retornos do Reviewer ao Developer. Nenhuma parada por orçamento.
- O custo por semana subiu de US$ 98 para US$ 141 e depois para US$ 99 (a última semana só tem 3 dias).

### 2.2 Composição do custo técnico (estimativa com preços do Opus 5.5)

Preços: input US$ 4, cache write US$ 5 (5 min) ou US$ 8 (1 h), cache read US$ 0,20 e output US$ 20 por milhão de tokens.

| Componente | Tokens | Custo estimado | Parte |
|---|---|---|---|
| Cache write | 20,7 M | US$ 103 a 165 | **35% a 55%** |
| Output (inclui raciocínio) | 4,4 M | US$ 89 | ~30% |
| Cache read | 261,3 M | US$ 52 | ~17% |
| Input sem cache | 4,1 M | US$ 16 | ~5% |

A soma com TTL de 5 min dá US$ 261, e com 1 h dá US$ 323. O valor medido (US$ 300) fica entre os dois, então a sessão usa as duas durações. O SDK não informa o TTL de cada escrita.

**Leitura.** Quase nada é input "frio". O custo vem de três coisas:

1. **Escrever no cache** tudo o que entra a cada turno: resultado de ferramenta, saída de comando, arquivo lido.
2. **Reler esse cache** em todo turno seguinte. O custo cresce com o número de turnos vezes o tamanho do contexto.
3. **Gerar output.** Os relatórios estruturados e o raciocínio contam como output.

O contexto fixo (system prompt e `knowledge`) é pequeno, de 3 a 5 mil tokens por agente (`agent-context.footprint.ts`). Não é o gargalo.

### 2.3 Por agente (dezembro, execuções concluídas, médias por execução)

| Agente | Modelo | Exec. | Custo total | Turnos | Cache read | Cache write | Output | Custo/exec |
|---|---|---|---|---|---|---|---|---|
| Developer | Opus | 155 | US$ 167,17 | 21 | 1,02 M | 53 k | 16 k | US$ 0,94 |
| Supervisor | Opus | 134 | US$ 65,92 | 16 | 192 k | 34 k | 7,7 k | US$ 0,46 |
| Reviewer | Opus | 116 | US$ 45,36 | 12 | 238 k | 34 k | 2,9 k | US$ 0,38 |
| Atlas (planejar) | Opus | 78 | US$ 17,71 | 6 | 76 k | 15 k | 5,0 k | US$ 0,23 |
| James | Opus (até 19/12) | 140 | US$ 16,82 | 3 | 25 k | 12 k | 1,2 k | US$ 0,12 |
| Documentation | Opus | 80 | US$ 14,55 | 5 | 62 k | 14 k | 1,7 k | US$ 0,16 |
| James | Haiku (desde 19/12) | 310 | US$ 1,31 | 2 | 21 k | 12 k | 1,4 k | US$ 0,004 |
| Finalizer | Sonnet | 70 | US$ 1,93 | 1 | 3 k | 5 k | 1,0 k | US$ 0,03 |

O James no Haiku custa 30 vezes menos por mensagem que no Opus, e essa troca já foi feita (19/12). Os US$ 16,82 do James no Opus são **passado** e não entram na meta de economia.

### 2.4 Ferramentas pedidas (dezembro, eventos `TOOL_REQUESTED`)

| Agente | Bash | Read | Grep | Glob | Edit/Write | WebFetch/Search |
|---|---|---|---|---|---|---|
| Developer | **2.312** | 297 | 152 | 64 | 315 | 105 |
| Supervisor | — | **991** | 553 | 519 | — | — |
| Reviewer | 224 | **509** | 356 | 114 | — | — |
| Atlas | — | 103 | 93 | 114 | — | — |
| Documentation | 145 | 32 | 40 | 32 | 22 | — |

Skills abertas: `verification-before-completion` 37 vezes, `receiving-code-review` 9, `test-driven-development` 8, `systematic-debugging` 5, `owasp-security` 2. A carga sob demanda funciona.

### 2.5 Concentração no Developer

| Turnos por execução | Execuções | Custo |
|---|---|---|
| 1 a 10 | 64 | US$ 14,44 |
| 11 a 25 | 52 | US$ 40,52 |
| 26 a 50 | 34 | US$ 64,61 |
| 51 ou mais | 22 | US$ 47,63 |

As 56 execuções com mais de 25 turnos (33% das execuções) somam **US$ 112, 67% do custo do Developer**. O cache read cresce com o quadrado dos turnos: cada turno relê tudo o que veio antes.

## 3. Gargalos, com evidência

| # | Gargalo | Evidência | Onde no código |
|---|---|---|---|
| G1 | **Roteamento de modelo quase sem efeito.** O Supervisor e o Reviewer quase nunca descem ao `AGENT_SUPPORT_MODEL`. *Correção de 30/12, na implementação:* a política já usa a complexidade do plano (`op.complexity ?? rules.complexity`); quem marca `high` é o próprio Atlas. Das 136 tarefas criadas desde 16/12, 106 vieram `high` do plano e só 22 caíram no padrão da operação por não ter estimativa | Desde 22/12: Supervisor 66 de 69 execuções no Opus com `principal_by_complexity/high`, Reviewer 54 de 55. A rubrica do Atlas manda escolher a maior na dúvida | `project-manager.definition.ts:117`, `task-manager.service.ts:192`, `model-policy.ts:45` |
| G2 | **Saída de comando inteira no contexto.** O Developer roda Bash cerca de 15 vezes por execução (build, testes, lint, git), e a saída completa vira cache write e é relida em todo turno seguinte | 2.312 Bash; 53 k de cache write por execução contra 3 a 5 k de contexto fixo. No Claude não há corte de saída: o `command-output.formatter.ts` só vale no Codex | `claude-agent-sdk.runtime.ts` `buildOptions` (só `PreToolUse`) |
| G3 | **O mesmo repositório lido três vezes por agentes Opus.** O Supervisor investiga, o Developer investiga de novo e o Reviewer também | 991, 297 e 509 `Read`. O RM-022 passou ao Developer só a lista de leituras com hash, não o que foi apurado | `task-execution.workflow.ts`, contratos de entrada |
| G4 | **Sessões longas do Developer.** Sem compactação nem limite de contexto: o custo cresce com turnos × contexto | 22 execuções com 51+ turnos custaram US$ 47,63 (`maxTurns` 60) | `developer.definition.ts:77` |
| G5 | **Output sem controle de esforço.** `effort` não é configurado em nenhum agente, e o raciocínio é cobrado como output | Output = ~30% do custo técnico; o Supervisor gera 7,7 k de output para um plano | `effort?:` existe em `Options` (sdk.d.ts:100) e não é usado |
| G6 | **Leitura integral sem gate.** Nenhum hook avalia o tamanho do arquivo antes do `Read` (o Shunt bloqueia acima de 350 linhas) | Não medido: a telemetria registra só o nome da ferramenta, sem o tamanho do resultado | `buildOptions` |
| G7 | **Retrabalho e falha também custam.** | Jobs incompletos: US$ 43 (14%). 31 retornos do Reviewer. 39 execuções técnicas falharam | — |
| G8 | **A telemetria não vê o tamanho do que entra.** Sem `PostToolUse`, não dá para saber qual ferramenta enche o contexto, nem se uma leitura repete um arquivo já lido | Só `TOOL_REQUESTED` com o nome | `agent-execution-tracker.service.ts` |

## 4. Já está bom (não mexer sem motivo)

- **Skills sob demanda** (`capabilities/skills`), conhecimento declarado por agente com teto de 800 palavras, e `settingSources: []`: o SDK não carrega `CLAUDE.md` nem plugins da máquina.
- **`strictMcpConfig: true`**: os conectores da conta não entram no contexto.
- **James e resumidor no Haiku**, **Finalizer no Sonnet**, **Atlas sem modelo para roadmap em documento** (`roadmap-document.parser.ts`).
- **Operações já determinísticas**: comandos `aprovo`, `retoma` e `cancela`, consulta de status (`task-details.builder.ts`), mensagem curta (`plan-message.builder.ts`), vigia (`ExecutionWatchdogService`), diagnóstico (`diagnostico_operacional`), print de tela (`desktop-command.parser.ts`).
- **Custo por execução** (`AGENT_MAX_BUDGET_USD`), **limite de rodadas** no workflow e **custo desconhecido separado** no relatório.

## 5. Oportunidades que o pedido não citou

1. **Calibrar a complexidade (G1)** é a alavanca mais barata. A política já usa a estimativa do Atlas; o que falta é calibrar a rubrica dele, que hoje põe 78% das tarefas em `high`. Mexer na rubrica muda o comportamento do Atlas e fica para decisão do dono, com a origem da complexidade (`modelDecision.complexitySource`) já gravada para medir. Estimativa: se metade das tarefas de código for `medium`, Supervisor e Reviewer no Sonnet (metade do preço do Opus 5.5) economizam cerca de US$ 28 por mês, 8% do total. Não usa nenhum mecanismo novo.
2. **`effort` por papel (G5).** Os testes de verificação e a revisão de rotina não precisam de esforço máximo. Mexe direto no output, o componente mais caro por token.
3. **Cortar a saída do Bash com `PostToolUse.updatedToolOutput` (G2).** O SDK permite trocar a saída de qualquer ferramenta antes de ela entrar no modelo. A saída inteira fica num arquivo do workspace, que o agente lê por intervalo se precisar. O Shunt não faz isso: ele só bloqueia leituras.
4. **Execução determinística de verificação.** Build, lint e testes rodados pelo backend, com resumo estruturado (passou, falhou, primeiras falhas), em vez de o Developer ler a saída inteira.
5. **Contrato de transferência Supervisor → Developer → Reviewer** com o que foi apurado: arquivos, símbolos e linhas. O Reviewer continua com acesso às fontes originais.
6. **Ordem estável do prefixo** (system prompt, depois `knowledge`, depois o conteúdo variável) para aproveitar o cache entre execuções seguidas do mesmo agente.
7. **TTL do cache.** O cache de 1 h só compensa a partir da segunda leitura. Medir qual TTL o SDK usa por agente antes de mexer.

## 6. O que não foi possível medir agora (vira tarefa da fase 1)

- Tamanho do resultado de cada ferramenta e quais arquivos são relidos sem mudança.
- Distribuição do cache write entre saída de Bash, `Read` e o próprio raciocínio.
- Tokens de raciocínio separados: o SDK não os informa à parte do output.
- Qualidade, que exige a bateria comparativa (`03-benchmark.md`).
