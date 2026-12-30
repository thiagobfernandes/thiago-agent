# Token Optimization & Model Routing · Arquitetura e decisões

## Visão

A otimização é uma capacidade do `agent-kit`, não um módulo de feature: todo agente, presente ou futuro, passa pelo `ClaudeAgentSdkRuntime` (e pelo `CodexLocalRuntime`), e é ali que ela entra. Nenhum repositório, serviço ou plugin novo.

```mermaid
flowchart LR
  subgraph Decisão antes da execução
    A[Plano aprovado<br/>complexidade, risco] --> R[ModelRouter<br/>model-policy.ts estendido]
    R -->|determinístico| D[Serviços do backend<br/>verificação, git, status]
    R -->|modelo| P[AgentRuntimePort<br/>Claude · Codex · futuros]
  end
  subgraph Durante a execução
    P --> H1[PreToolUse<br/>segurança → gate de leitura]
    H1 --> T[Ferramenta]
    T --> H2[PostToolUse<br/>medir → cortar saída]
    H2 --> M[Modelo]
  end
  H2 --> TL[(agent_execution_events<br/>tamanhos e hashes)]
  M --> TR[AgentExecutionTracker<br/>tokens, custo, cache]
  TR --> B[TokenBudget<br/>observação]
  TL --> REP[costs:report · diagnóstico · Studio]
  B --> REP
```

## Peças novas

| Peça | Arquivo (proposto) | Camada |
|---|---|---|
| `ToolOutputMeterHook` | `agent-kit/infrastructure/tool-output-meter.hook.ts` | infra (PostToolUse, só medir) |
| `ReadGateHook` | `agent-kit/infrastructure/read-gate.hook.ts` | infra (PreToolUse) |
| `ToolOutputTrimmerHook` | `agent-kit/infrastructure/tool-output-trimmer.hook.ts` | infra (PostToolUse, `updatedToolOutput`) |
| `TokenOptimizationEnvironmentSchema` | `agent-kit/infrastructure/token-optimization-environment.schema.ts` | infra |
| `ModelRouter` (evolução de `chooseModel`) | `agent-kit/application/services/model-policy.ts` | application |
| `ModelProviderPort` | `agent-kit/application/ports/model-provider.port.ts` | application |
| `VerificationRunnerPort` + adapter npm | `modules/orchestration/...` | application/infra |
| `RepositoryMapService` (Bulk Reader) | `modules/agents/bulk-reader/` (ferramenta `mapa_do_codigo`) | agents |
| `HandoffContextType` | `agent-kit/domain/handoff-context.type.ts` | domain |
| `TokenBudgetService` | `agent-kit/application/services/token-budget.service.ts` | application |

## Decisões

### ADR-T01 · Hooks no runtime, não plugin do Claude Code

- **Contexto.** O Shunt é um plugin do Claude Code com hooks `command` (scripts bash + `jq`). O NOUS roda o SDK com `settingSources: []` e já registra hooks em processo (`destructive-command.hook.ts`, `secret-file.hook.ts`).
- **Decisão.** Os mecanismos são hooks `callback` TypeScript registrados no `buildOptions`, com testes Vitest como os hooks atuais.
- **Por quê.** Sem processo filho por chamada (latência), tipados, testáveis, valem igual para todos os agentes e não dependem do que está instalado na máquina. Um plugin exigiria `settingSources` ou `plugins`, o que abriria a porta a configurações da máquina.
- **Consequência.** O mesmo código vira a base de um plugin para o Claude Code interativo do dono, se ele quiser no futuro (fora do escopo).

### ADR-T02 · Ordem dos hooks: segurança primeiro, economia depois, fail-open

- `PreToolUse`: MCP não declarado → segredo → comando destrutivo/lista exata → operação → **gate de leitura**. A economia só vê o que a segurança deixou passar.
- `PostToolUse`: **medidor** (sempre, só lê) → **cortador** (se ligado).
- Exceção em hook de economia devolve `{}` (o resultado original segue) e grava `token.hook.failed`.
- Na rodada irrestrita (regra 09) entra só o medidor.

### ADR-T03 · Cortar saída com `PostToolUse.updatedToolOutput`

- **Contexto.** No SDK 0.3.341, `updatedToolOutput` "replaces the tool output before it is sent to the model" para qualquer ferramenta. O Shunt não corta saída de comando; o maior volume do NOUS é Bash (2.312 chamadas do Developer em dezembro).
- **Decisão.** Acima de `AGENT_TOKEN_BASH_MAX_LINES` (padrão 200), o modelo recebe as primeiras 40 linhas, as últimas 120, as linhas que casam com padrões de erro (`error`, `FAIL`, `✗`, `Error:`, `at `), o código de saída e o caminho `storage/tool-outputs/<execução>/<tool_use_id>.log`.
- **Por quê.** O fim da saída de teste e de build é onde fica o resultado. As linhas de erro do meio garantem que nenhuma falha suma. O arquivo permite ler o resto por intervalo.
- **Risco.** Perder uma evidência no meio. Mitigação: padrões de erro preservados, aviso explícito de truncamento ("N linhas omitidas, leia o arquivo"), e o relatório de verificação (ADR-T06) não depende desse corte.

### ADR-T04 · Gate de leitura como o Shunt, com saída melhor

- Acima de `AGENT_TOKEN_READ_MAX_LINES` (padrão 350, o valor do Shunt), um `Read` sem `offset`/`limit` é recusado. A mensagem de recusa traz o **mapa de símbolos do arquivo** (classes, funções e métodos com linha), gerado por AST, para o agente pedir só o trecho.
- Leitura com intervalo sempre passa. Arquivo `.md` de roadmap ou de requisitos lido pelo Atlas fica numa lista de exceção configurável.
- Brecha conhecida do Shunt: ler um arquivo grande em pedaços. O medidor conta isso (leituras parciais do mesmo arquivo por execução) para decidir se precisa de regra.

### ADR-T05 · Leitura repetida: avisar, não bloquear

- O medidor guarda, por execução, `hash(caminho) → hash(conteúdo)`. Se o mesmo arquivo for lido de novo sem mudança, o cortador troca a saída por "conteúdo idêntico ao lido no turno N; nada mudou".
- Só na mesma execução, porque o modelo ainda tem o conteúdo no contexto. Entre agentes, quem resolve é o contrato de transferência (ADR-T08).

### ADR-T06 · Verificação determinística pelo backend

- Build, lint e testes rodam por um `VerificationRunnerPort` com a lista de comandos do projeto (`package.json`), no worktree da tarefa, com timeout. O resultado é estruturado: comando, código de saída, duração, contagem e as N primeiras falhas.
- O Developer continua podendo rodar comandos. O relatório do backend vira a **evidência oficial** para o Reviewer e para o aviso de "verificação incompleta" (RM-023).
- Não muda permissão nenhuma: são os mesmos comandos que o Developer já roda.

### ADR-T07 · Roteamento de modelo pela complexidade do plano

- **Contexto (G1).** `policies[Development].complexity = 'high'` está fixo, então o `AGENT_SUPPORT_MODEL` nunca vale para código.
- **Decisão.** `ExecutionPolicy.complexity` passa a vir da tarefa aprovada (estimativa do Atlas, gravada na revisão do plano). O valor da operação vira só o padrão, quando o plano não informa. Piso por papel: o Developer de código continua no principal (experimento separado) e o Reviewer de projeto profissional com efeito externo também.
- `effort` por papel e complexidade (`low` para Finalizer e resumidor, `medium` para Supervisor e Reviewer em complexidade média, padrão nos demais).
- **Rollback.** `AGENT_MODEL_COMPLEXITY_SOURCE=operation` volta ao comportamento atual.
- **Medição.** Comparar `reviewerReturns` e retrabalho por job antes e depois, com pelo menos 10 jobs por janela (regra do `medicao-custo.md`).

### ADR-T08 · Contrato de transferência entre agentes

- Um `HandoffContextType` tipado (Zod) com tarefa, objetivo, estado, requisitos, decisões, arquivos lidos e alterados (com `arquivo:linha` e hash), testes executados, pendências, impedimentos, referências e evidências.
- O Supervisor o produz, o Developer o recebe e acrescenta, e o Reviewer o recebe **como pista**, com a instrução de conferir na fonte (RN-01).
- Substitui o texto livre que hoje faz cada agente reconstruir o contexto. Fica no estado do workflow e no diário (`workflow_steps`).

### ADR-T09 · Bulk Reader determinístico primeiro

- Uma ferramenta custom `mapa_do_codigo` (no processo, só leitura) com três modos: estrutura (árvore e tamanhos), símbolos (API do compilador `typescript`, já dependência do projeto, para TS e JS; ripgrep para o resto) e busca (ripgrep com contexto limitado). Tudo com `arquivo:linha`.
- A delegação a um modelo econômico fica atrás de um port, desligada. Quando ligada, usa o `AGENT_ECONOMY_MODEL` na mesma conta roteada, com o consumo gravado como execução própria (RNF-05). Nunca para editar: o Shunt mostra que o resumo não traz linhas confiáveis.

### ADR-T10 · Cache com chave de conteúdo

- Chave: `projeto + caminho real do repositório + commit HEAD + hash do status do worktree + versão do extrator`. Valor: mapa do repositório e mapas de símbolos por arquivo (chave: hash do conteúdo).
- Em memória por processo, com teto, mais `storage/cache/` em disco. Projeto profissional nunca compartilha entrada com o pessoal.
- **Prompt caching** já é automático no SDK. A ação é manter o prefixo estável (system prompt, depois `knowledge` em ordem fixa, depois o conteúdo variável) e medir a taxa de cache por agente.
- **Cache semântico** de respostas: não adotar agora. As respostas dependem do estado do repositório e o risco de resposta velha é alto. Reavaliar com dados.

### ADR-T11 · Orçamento em observação

- `TokenBudgetService` compara cada execução com limites por papel, projeto, tarefa e período (`AGENT_TOKEN_BUDGETS` em JSON) e com o p90 histórico do papel. Ao passar, grava `token.budget.exceeded` e avisa o dono. Não interrompe.
- O corte por custo que já existe (`AGENT_MAX_BUDGET_USD`) não muda.

### ADR-T12 · Provedores independentes, sem provedor novo agora

- O `AgentRuntimePort` já separa o motor (Claude e Codex). O `ModelRouter` passa a devolver `{ provider, model, effort, reason }`. OpenAI, Gemini e Ollama ficam como valores do enum e adapters ausentes: escolher um deles falha com mensagem clara até existir adapter.
- Nenhum código privado vai a provedor novo sem autorização escrita do dono (RNF-07). Ollama local é o primeiro candidato, por não transmitir dados.

## Flags (todas em `TokenOptimizationEnvironmentSchema` e `.env.example`)

| Variável | Padrão | Efeito |
|---|---|---|
| `AGENT_TOKEN_METER` | `on` | Mede o tamanho dos resultados de ferramenta (sem alterar nada) |
| `AGENT_TOKEN_READ_GATE` | `observe` | `off`, `observe` (só registra o que recusaria) ou `on` |
| `AGENT_TOKEN_READ_MAX_LINES` | `350` | Limite do gate |
| `AGENT_TOKEN_BASH_TRIM` | `observe` | `off`, `observe` ou `on` |
| `AGENT_TOKEN_BASH_MAX_LINES` | `200` | Limite do corte |
| `AGENT_TOKEN_REPEAT_READ` | `observe` | Aviso de leitura repetida |
| `AGENT_MODEL_COMPLEXITY_SOURCE` | `operation` | `operation` (atual) ou `plan` |
| `AGENT_EFFORT_POLICY` | `off` | `off` ou `by_role` |
| `AGENT_VERIFICATION_RUNNER` | `off` | Verificação pelo backend |
| `AGENT_HANDOFF_CONTEXT` | `off` | Contrato de transferência |
| `AGENT_BULK_READER` | `off` | Ferramenta `mapa_do_codigo` |
| `AGENT_BULK_READER_DELEGATE` | `off` | Delegação ao modelo econômico |
| `AGENT_TOKEN_BUDGET` | `observe` | `off` ou `observe` |
