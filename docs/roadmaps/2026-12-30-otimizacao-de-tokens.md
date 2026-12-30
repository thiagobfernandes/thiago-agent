# Token Optimization & Model Routing

Reduzir o consumo de tokens de todo o NOUS sem perder qualidade, segurança ou governança. Antes de cada item, leia `docs/nous/tokens/` (README, diagnóstico, requisitos, arquitetura e decisões, benchmark). A Fase 0 (diagnóstico com os dados reais de dezembro) está em `docs/nous/tokens/00-diagnostico.md`.

Regras para todos os itens:

- Cada mecanismo tem flag própria, nasce desligado ou em observação e volta ao comportamento anterior quando desligado.
- Hooks de economia são fail-open e rodam depois dos de segurança. Nenhum hook de segurança muda.
- A telemetria guarda só tamanhos, contagens, hashes e nomes de ferramenta, nunca conteúdo (regra 08). Caminho de arquivo, só como hash.
- O Reviewer e o Argos continuam com acesso às fontes originais. Resumo é pista, não evidência.
- Nenhum provedor, serviço pago ou dependência nova sem autorização do dono.

A ordem segue as dependências reais: medir (1), depois a alavanca mais barata e de maior efeito, que é o roteamento pela complexidade do plano (2), depois interceptação (3), determinismo (4), leitura em lote (5), contexto e cache (6), orçamento e painel (7) e, por fim, a comprovação (8).

## Fase 1 — Telemetria de ferramentas e linha de base
- [x] Medidor PostToolUse: tamanho do resultado de cada ferramenta por execução
  - hook PostToolUse registra bytes, linhas e tokens estimados por ferramenta em `agent_execution_events`, sem conteúdo e sem alterar o resultado
  - leitura repetida do mesmo arquivo sem mudança (hash do caminho e do conteúdo) e leitura parcial são contadas por execução
  - flag `AGENT_TOKEN_METER`, fail-open, spec cobrindo Read, Bash, Grep, WebFetch e MCP; também ativo na rodada irrestrita, só medindo
- [x] Relatório de tokens por agente, modelo, projeto, tarefa, sessão e período
  - `costs:report` ganha input, output, cache read, cache write e a taxa de cache por agente e modelo, com o valor real separado do estimado
  - nova seção com os 10 maiores consumidores de contexto por ferramenta (somados pelo medidor)
  - teste em Postgres descartável com reconciliação dos totais
- [ ] Linha de base registrada em `docs/nous/tokens/linha-de-base.md`
  - 7 dias de medição com o medidor ligado, comparados ao diagnóstico de dezembro
  - distribuição do cache write entre Bash, Read, outras ferramentas e raciocínio, com o método explicado

## Fase 2 — Roteamento pela complexidade do plano e esforço por papel
- [x] Complexidade vinda do plano aprovado
  - `ExecutionPolicy.complexity` usa a estimativa da tarefa aprovada quando `AGENT_MODEL_COMPLEXITY_SOURCE=plan`; o valor por operação vira só o padrão
  - os pisos se mantêm: Developer de código no principal, risco elevado em projeto profissional no principal, revisão sem escopo no principal
  - specs do `model-policy` e do `operation-policy` cobrem os dois modos; `modelDecision` grava a origem da complexidade
- [x] `effort` por papel e complexidade
  - `AGENT_EFFORT_POLICY=by_role` aplica `effort` no SDK (Finalizer e resumidor baixo, Supervisor e Reviewer médio em complexidade média) e grava em `modelDecision`
  - com `off`, as opções enviadas ao SDK são idênticas às de hoje (teste de snapshot das opções)
- [ ] `ModelRouter` independente de fornecedor
  - a decisão devolve `{ provider, model, effort, reason }`; os provedores sem adapter (OpenAI, Gemini, Ollama) falham com mensagem clara
  - a lista de operações determinísticas (git, status, Trello, testes) fica documentada no router, sem modelo
  - nenhum provedor novo é chamado; conta e aprovação continuam decididas antes, em `routeAccount`

## Fase 3 — Interceptação de ferramentas com hooks
- [x] Gate de leitura integral (350 linhas, configurável)
  - `Read` sem offset/limit acima de `AGENT_TOKEN_READ_MAX_LINES` é recusado com a orientação e o mapa de símbolos do arquivo (classe, função e método com linha)
  - modo `observe` só registra o que recusaria; leitura com intervalo sempre passa; lista de exceção configurável
  - spec cobre os limites (350 passa, 351 recusa), arquivo ausente, intervalo e exceção
- [x] Corte de saída do Bash com `updatedToolOutput`
  - acima de `AGENT_TOKEN_BASH_MAX_LINES`, o modelo recebe o começo, o fim, as linhas de erro, o código de saída e o caminho da saída completa em `storage/tool-outputs/`
  - nenhuma linha com padrão de erro some; o aviso de truncamento diz quantas linhas foram omitidas e como ler o resto
  - modo `observe` mede a economia que teria sem mudar nada; a saída completa é apagada no fim da tarefa
- [ ] Aviso de leitura repetida e teto para WebFetch e MCP
  - releitura sem mudança na mesma execução recebe "conteúdo idêntico ao do turno N" no lugar do texto (flag `AGENT_TOKEN_REPEAT_READ`)
  - WebFetch e MCP acima do teto são cortados com o caminho do conteúdo completo
  - a ordem dos hooks é testada: segredo, destrutivo, operação, economia

## Fase 4 — Execução determinística e menos redundância
- [ ] Verificação pelo backend (`VerificationRunnerPort`)
  - build, lint e testes do `package.json` rodam no worktree da tarefa com timeout e saída estruturada (comando, código, duração, falhas)
  - o relatório vira evidência para o Reviewer e para o aviso de verificação incompleta (RM-023)
  - flag `AGENT_VERIFICATION_RUNNER`; com `off`, o fluxo é o de hoje
- [ ] Resumo de git para o Reviewer e a Documentation
  - arquivos alterados, `--stat` e o diff por arquivo sob demanda, montados pelo backend
  - o Reviewer continua com `git diff`, `git status` e `git log` liberados para conferir
- [ ] Inventário das operações que ainda usam modelo sem precisar
  - lista com evidência da telemetria (consulta de tarefa, card, branch, commit, disponibilidade de agente) e decisão por item
  - cada item trocado por serviço determinístico tem cenário em `test/scenarios/`

## Fase 5 — Bulk Reader e análise estática
- [ ] Ferramenta `mapa_do_codigo` (estrutura, símbolos e busca)
  - estrutura de diretórios com tamanhos, símbolos e assinaturas pela API do compilador `typescript` (TS e JS) e ripgrep no resto, sempre com `arquivo:linha`
  - só leitura, respeita `isSecretPath` e o escopo do workspace, com saída limitada
  - liberada para Supervisor, Developer, Reviewer e Atlas atrás de `AGENT_BULK_READER`
- [x] Delegação opcional a modelo econômico
  - port desligado (`AGENT_BULK_READER_DELEGATE`); quando ligado, usa o `AGENT_ECONOMY_MODEL` na conta roteada e grava a execução própria
  - a resposta delegada nunca é usada para editar e sempre traz as referências de onde tirou
- [ ] Prompts do Supervisor e do Reviewer orientados a mapear antes de ler
  - o system prompt diz quando usar o mapa e quando ler o trecho; os testes de footprint mantêm o teto

## Fase 6 — Contexto entre agentes e cache
- [ ] Contrato de transferência (`HandoffContextType`)
  - schema Zod com tarefa, objetivo, estado, requisitos, decisões, arquivos (com linha e hash), testes, pendências, impedimentos, referências e evidências
  - Supervisor produz, Developer acrescenta, Reviewer recebe como pista; tudo gravado no diário (`workflow_steps`)
  - flag `AGENT_HANDOFF_CONTEXT`; teste do workflow com agentes falsos confere que objetivo, requisitos, decisões, autorizações e critérios chegam intactos
- [ ] Cache de mapa do repositório e de símbolos
  - chave: projeto, caminho real, commit, hash do status do worktree e versão do extrator; símbolos por hash de conteúdo
  - isolado por projeto (pessoal e profissional nunca compartilham entrada), com teto e invalidação testados
- [ ] Prefixo estável para o cache de prompt
  - teste garante que o system prompt e o conhecimento de cada agente não contêm data, id ou valor variável
  - a taxa de cache por agente entra no relatório e no diagnóstico
- [ ] Compactação guiada das sessões longas do Developer
  - medir o efeito de `PreCompact` com instruções que preservam objetivo, decisões, autorizações e evidências, em modo de observação

## Fase 7 — Orçamento de tokens e observabilidade
- [ ] `TokenBudgetService` em observação
  - limites por papel, projeto, tarefa, sessão, modelo e período em `AGENT_TOKEN_BUDGETS`, sem bloquear nada
  - evento `token.budget.exceeded` e aviso ao dono quando uma execução passa do limite ou do p90 do papel
  - o `AGENT_MAX_BUDGET_USD` existente não muda
- [ ] Diagnóstico pelo WhatsApp sem modelo
  - "consumo da semana" traz tokens, custo, taxa de cache, leituras e saídas evitadas e as execuções anormais, separando real de estimado
- [ ] Leitura pronta para o NOUS Studio
  - endpoint ou consulta documentada com os mesmos agregados, paginado, em `ResponseDTO`, sem conteúdo de conversa

## Fase 8 — Benchmark, documentação e validação
- [ ] Bateria comparativa (`evals/datasets/token-bench.v1.json`)
  - as oito demandas de `docs/nous/tokens/03-benchmark.md`, com 3 repetições nos modos original e otimizado, dentro do teto `EVAL_MAX_USD`
  - o consumo do modelo auxiliar e do backend é somado ao lado otimizado
- [ ] Relatório consolidado com evidências
  - tabela de antes e depois por métrica, com a variação entre repetições e as metas atingidas ou não, sem declarar meta sem dado
  - recomendação de quais flags ligar em produção e em que ordem
- [ ] Documentação final
  - `docs/nous/tokens/05-guia-educacional.md` atualizado com o código real implementado; README, `CLAUDE.md` e `.env.example` com as flags novas
