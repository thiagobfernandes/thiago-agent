# Token Optimization & Model Routing

Demanda estrutural do NOUS para reduzir o consumo de tokens de todos os agentes sem perder qualidade, segurança ou governança.

| Arquivo | Conteúdo |
|---|---|
| [00-diagnostico.md](00-diagnostico.md) | Fase 0: dados reais de dezembro, gargalos com evidência e oportunidades que o pedido não citou |
| [01-requisitos.md](01-requisitos.md) | Requisitos funcionais e não funcionais, regras de negócio e casos de uso |
| [02-arquitetura-e-decisoes.md](02-arquitetura-e-decisoes.md) | Desenho, ADR-T01 a T12 e flags |
| [03-benchmark.md](03-benchmark.md) | Bateria comparativa, métricas e metas experimentais |
| [04-estudo-destilacao.md](04-estudo-destilacao.md) | Estudo de destilação, fine-tuning, DPO e modelos locais (sem execução) |
| [05-guia-educacional.md](05-guia-educacional.md) | Guia de estudo: tokens, hooks, skills, contexto, cache, roteamento e destilação |
| [Roadmap](../../roadmaps/2026-12-30-otimizacao-de-tokens.md) | 8 fases no formato que o Atlas segue |

## Estado da implementação (30/12/2026, branch `feat/token-optimization`)

| Item do roadmap | Estado | Onde |
|---|---|---|
| Medidor de saída de ferramentas | Feito, ligado (`AGENT_TOKEN_METER`). Grava um resumo por execução em `agent_executions.metadata.toolOutput` (tamanho, linhas, tokens estimados por ferramenta; leituras inteiras, parciais e repetidas por hash), em vez de um evento por chamada: sem migration e sem escrita no banco a cada ferramenta | `tool-output.meter.ts`, `token-optimization.hooks.ts` |
| Relatório de tokens | Feito: `costs:report` traz tokens e taxa de cache por agente e modelo, os 10 maiores consumidores por ferramenta e a economia por modo dos hooks | `demand-cost-report.sql.ts` |
| Linha de base de 7 dias | Pendente: depende de 7 dias com o medidor ligado em produção | — |
| Origem da complexidade | Feito: `modelDecision.complexitySource` (`plan` ou `operation`). A ligação plano → política já existia; o viés está na rubrica do Atlas (ver G1) | `task-manager.service.ts`, `model-policy.ts` |
| `effort` por papel | Feito, desligado (`AGENT_EFFORT_POLICY=off`). Com `by_role`: Finalizer `low`; Supervisor e Reviewer `medium` em complexidade baixa ou média; grava `effort` na execução | `claude-agent-sdk.runtime.ts` |
| `ModelRouter` por fornecedor | Pendente | — |
| Gate de leitura (350 linhas) | Feito, observando. Com `on`, recusa e devolve o mapa de símbolos do arquivo | `token-optimization.hooks.ts`, `file-outline.builder.ts` |
| Corte da saída do Bash | Feito, observando. Com `on`, usa `updatedToolOutput`: começo, fim, linhas de erro e o caminho da saída inteira, apagada no fim da execução | `command-output.trimmer.ts` |
| Aviso de leitura repetida | Feito, observando. Troca a releitura sem mudança por aviso só uma vez seguida, só dentro de 20 chamadas e esquece tudo na compactação (`PreCompact`) | `tool-output.meter.ts` |
| Teto para WebFetch e MCP | Pendente | — |
| Delegação ao modelo econômico | Feito, desligado (`AGENT_BULK_READER_DELEGATE`). Ferramenta `ler_com_leitor` para todo agente que lê; o Haiku lê na pasta e na conta de quem pergunta e responde com arquivo:linha; execução própria (papel `bulk_reader`), então o custo entra no relatório. O gate de leitura sugere a ferramenta quando ligada | `modules/agents/bulk-reader/` |
| Fases 4 a 8 (resto) | Pendentes | — |

Fora do escopo desta entrega: o runtime Codex (os hooks são do Claude Agent SDK). Na rodada irrestrita do dono (regra 09), só o medidor roda; nada é recusado nem alterado.

## Referências estudadas

- Spotify Portal, "Portal by Spotify cut my Claude Code token usage by 90%" (set/2026), e o plugin **Shunt** (`sorantis/portal-ai-plugins`, branch `add-shunt-claude`, Apache-2.0). Dois hooks `PreToolUse` (Read e Bash) recusam leitura integral acima de 350 linhas (`SHUNT_MIN_LINES`) e mandam ao leitor em lote, que delega a um modelo menor. A economia medida, de 82% a 94% por leitura num único monorepo, é declarada pelo autor e não conta os tokens do modelo auxiliar nem o custo da sessão inteira. Ele não corta saída de comando nem resultado de MCP e não usa cache.
- Spotify Engineering, "Inside the Archive: 2025 Wrapped" (mar/2026): destilação de um modelo de fronteira num menor com um conjunto ouro, DPO com avaliação humana, avaliação por amostra com LLM como juiz e várias consultas pequenas por item.
- Anthropic: página de preços (30/12/2026), prompt caching e os tipos de hook do `@anthropic-ai/claude-agent-sdk` 0.3.341 (`HOOK_EVENTS`, `PostToolUseHookSpecificOutput.updatedToolOutput`, `Options.effort`).

## Dependências avaliadas

Nenhuma dependência nova é necessária nas fases 1 a 7. O compilador `typescript` (AST) já é dependência, e o `rg` (ripgrep) já está instalado na máquina. O Shunt não foi incorporado: ele depende do Portal da Spotify (`portal-cli`, AiKA) e de scripts bash. O NOUS reimplementa a ideia como hooks TypeScript no runtime (ADR-T01).
