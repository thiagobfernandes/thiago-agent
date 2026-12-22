# NOUS · Linha de base (tarefa NOUS-001 do roadmap)

Registro do estado do repositório antes das correções do roadmap de evolução. Serve para outra pessoa localizar os pontos de decisão, repetir as verificações e saber o que já foi medido e o que ainda não foi.

Nomes de projeto e códigos de demanda deste arquivo são fictícios (projeto profissional **Orbita**, prefixo `ORB`). O repositório é público: nada de nome de cliente, telefone ou conteúdo de conversa aqui.

## 1. Revisão analisada

| Item | Valor |
|---|---|
| Revisão | `10094ba` (`main`, merge do PR #6). É a mesma revisão da auditoria de 21/12/2026 |
| Branch deste registro | `docs/nous-001-linha-de-base`, criada de `origin/main` num worktree separado |
| PRs abertos que mudam as conclusões | **#7** (`feat/auditoria-fases-1-4`, 4 commits, 22 arquivos, +426/−71). Não integrado |
| Árvore principal | `main` com mudanças locais não commitadas de transcrição de áudio (`src/modules/transcription/`, `package.json`, `app.module.ts`, `.env.example`, `log-event.enum.ts`) e dois stashes. Fora do escopo; não foram tocadas |
| Ferramentas | Node 26.13.0 · npm 11.20.0 · TypeScript 6.0.3 · Vitest 4.1.12 · oxlint (`npm run lint`) · Nest CLI (`npm run build`) |

A auditoria descreve exatamente `10094ba`, então os achados abaixo valem para a `main`. Onde o PR #7 muda o resultado, a coluna "PR #7" diz o que muda. Tudo que o PR #7 faz foi validado só com mocks.

## 2. Como repetir as verificações

Sem credenciais reais, sem rede, sem banco:

```bash
git worktree add ../nous-baseline origin/main && cd ../nous-baseline
ln -s ../thiago-agent/node_modules node_modules      # ou npm ci
AGENT_WORKSPACE_PATH=/tmp npx vitest run             # ver item 3: a suíte depende dessa variável
npm run lint
npx tsc --noEmit -p tsconfig.json
npm run skills:check
npm run build
```

`npm run agents:eval` chama o modelo real e gasta tokens. Não faz parte da linha de base offline.

## 3. Resultado medido agora (21/12/2026, revisão `10094ba`)

| Comando | Resultado |
|---|---|
| `npx vitest run` sem `.env` | **61/62 arquivos**, 582 testes passam. Falha a coleta de `task-execution.processor.spec.ts`: `Invalid environment: "AGENT_WORKSPACE_PATH" is required` |
| `AGENT_WORKSPACE_PATH=/tmp npx vitest run` | 62/62 arquivos, **586/586 testes** |
| `npm run lint` | exit 0 |
| `npx tsc --noEmit` | exit 0 |
| `npm run skills:check` | 6 skills conferidas, exit 0 |
| `npm run build` | exit 0 |
| `npm run test:e2e` | exit 1: `No test files found` (não existe `*.e2e-spec.ts` nem pasta `test/`) |
| Branch do PR #7 (com `.env` local) | 63 arquivos, 599 testes, lint/tsc/build ok (medido em 21/12 ao abrir o PR) |

O log da execução traz stack traces de `whatsapp connection is not open`, `spawn EACCES` e `Execução fora do escopo aprovado`. São erros que os próprios testes provocam e registram; não são falhas.

**Métricas de custo, duração e retrabalho não foram medidas agora.** Exigem ler `agent_executions` no banco real, que tem dados profissionais. Os números da auditoria (US$ 98,33 em 45 tarefas com Developer em sete dias; US$ 44,83 na primeira passagem do Developer) são **dados históricos do relatório**, não desta medição. A medição reproduzível fica para NOUS-020.

## 4. Percurso de uma mensagem

### 4.1 Pedido de trabalho ("Atlas, implemente X no Orbita")

| # | Onde | O que decide |
|---|---|---|
| 1 | `whatsapp-baileys.messenger.adapter.ts` `handleMessagesUpsert` → `dispatchIncomingMessageSafely` | Só `type === 'notify'`. Resolve telefone (inclusive LID), registra contato, extrai texto. **Não há deduplicação por `messageId`** |
| 2 | `whatsapp-baileys-message.listener.ts` | Abre `CorrelationContext` com `requestId = messageId` |
| 3 | `receive-whatsapp-message.use-case.ts` `execute` | Allowlist do remetente. `ownerMessageId` só quando o remetente é o dono **e** o chat é individual. É a única prova de identidade do dono no resto do fluxo |
| 4 | `handle-conversation-message.use-case.ts` `execute` | Redige segredos, carrega conversa e **20 mensagens** (`MAX_HISTORY_MESSAGES`), monta `AtlasTurn` (4 últimas falas do dono, `immediate` = plano nas últimas 6 mensagens, `approval` = regex de aprovação) |
| 5 | Mesmo arquivo, `recover` | Caminho legado: plano pendente antigo + regex (`policies[classifyRequest(..)].card` ou palavras como `backend`, `skills`) → `atlas.handle(..., development: true)` |
| 6 | `atlas.service.ts` `handle` (1ª chamada, `commandsOnly`) | Comandos explícitos: `aprovo CÓDIGO`, `retoma CÓDIGO`, histórico, cancelar plano pendente, consulta ao Trello |
| 7 | `handle-conversation-message.use-case.ts` | Contexto restrito para quem não é dono (`atlas.privateContext`). Para o dono, `buildSafeHistory` devolve **o histórico inteiro**, inclusive de projeto profissional |
| 8 | `ConversationalAgent` (James) via `decideNextStep` | Decide `reply / propose_plan / execute / project / consult / restart`. Roda na **conta pessoal** (`routeAccount` sem escopo → `PERSONAL`) |
| 9 | `atlas.handle` (2ª chamada, `routed`) | Resolve projeto (`ProjectResolver`), decide `plan` por regex (`planning`, `software`, `internalScope`, `statusQuery`, `adjustment`) |
| 10 | `atlas.service.ts` `ask` | `TaskManager.identify` → categoria. Deduplicação por `fingerprint` (texto exato). **Projeto profissional ou confidencial vira `localPlan`** (o pedido copiado como título/objetivo); só projeto pessoal chama o modelo, com `account: PERSONAL` |
| 11 | `ask`, transação | `lockProject`, nova checagem de duplicidade, evento idempotente `plan:sha256(requesterId|messageId)`, reserva de códigos, grava tarefas `AWAITING_APPROVAL`, devolve o plano com "aprovo CÓDIGO" |

### 4.2 Aprovação e execução

| # | Onde | O que decide |
|---|---|---|
| 1 | Três regras concorrentes | (a) `isExplicitApproval` (regex de "sim", "pode seguir"…); (b) `isPlanStillInView`, janela de 6 mensagens; (c) James devolve `approvesPlan`/`execute`, aceito para o dono (`trustApproval`). Mais `aprovo CÓDIGO` explícito |
| 2 | `atlas.handle` `shortcut` | "sim" fora da janela → pede `aprovo CÓDIGO`. Operação `specific` (deploy, push, exclusão, pagamento, envio a terceiros) sempre exige o código |
| 3 | `project-execution.service.ts` `approve` | `lockDemand`; se já aprovado, responde "Aprovação já registrada" (protege aprovação dupla). Checa workspace, agentes, `specific`. `TaskManager.authorize` grava o digest do escopo |
| 4 | `scheduleReady` → `CreateTaskUseCase` | Cria a execução e enfileira (BullMQ) |
| 5 | `task-execution.processor.ts` → `execute-task.use-case.ts` | `confirmCard`: projeto ativo, cartão no Trello na lista certa, `TaskManager.policy` recalcula o digest. Caminho legado sem `operation` recorre a `TaskManager.identify` |
| 6 | `claude-agent-sdk.runtime.ts` + `account-router.ts` `routeAccount` | Conta `WORK` só para etapa técnica de projeto profissional na lista `AGENT_WORK_PROJECTS`; confidencial fora de etapa técnica falha. `AGENT_FULL_ACCESS` não vale com `projectId` |
| 7 | `policy-engine.ts` `applyPolicy` | Ferramentas por operação: `read` (Audit, Review, Supervisor, Reviewer) = só `Read/Glob/Grep`; `docs` = `.md`; `write` = Developer com `Edit/Write` e `Bash(npm …)` |
| 8 | `task-execution.workflow.ts` + `workflow-journal.ts` | Supervisor → Developer → Reviewer ⟲ → Documentation → Finalizer. O diário (`workflow_steps`) evita repetir etapa; etapa de escrita incerta gera `UncertainStepError` |

### 4.3 Consulta de status ("como está o Orbita?")

`HandleConversationMessage` → James decide `project` com `projectIntent: query` → `atlas.handle` com `routed = QUERY` → `plan = false` → `statusQuery` casa → `atlas.report(project, request)` monta o relatório do Kanban a partir do banco (1, 7 ou 30 dias). Nenhuma escrita. Sem plano pendente e sem decisão do James, a mensagem nem chega ao Atlas.

## 5. Achados P0 da auditoria × código atual

Estados: **confirmado** (o problema existe na `main`), **parcial**, **corrigido**, **não verificado**.

| # | Achado | Arquivo e símbolo na `main` | Teste existente | Estado na `main` | PR #7 |
|---|---|---|---|---|---|
| A1 | Pedido sem categoria com cartão vira `Development` (fallback permissivo) | `task-manager.service.ts` `identify` (`policies[classified].card ? classified : Operation.Development`); usado também em `authorize` e no caminho legado de `confirmCard` | Nenhum teste do fallback | **confirmado** | **parcial**: verbos de análise (verifique, analise, confira…) viram `Audit`; o resto continua `Development` |
| A2 | Auditoria poderia escrever | `policy-engine.ts` (`access: 'read'` → só `Read/Glob/Grep`); runtime ignora `AGENT_FULL_ACCESS` com `projectId` | `claude-agent-sdk.runtime.spec.ts`, `operation-policy.spec.ts` | **corrigido no executor** (a escrita é negada pela ferramenta). O risco que sobra é a classificação (A1) | sem mudança |
| A3 | Planejamento profissional copia a mensagem (título e checklist genéricos) | `atlas.service.ts` `ask` (`record.sensitive → localPlan`; planner com `account: PERSONAL`) | `project-management.spec.ts` | **confirmado** | **corrigido com mocks**: Atlas planeja na conta de trabalho (`routePlanningAccount`), com fallback local |
| A4 | Conteúdo profissional chega à conta pessoal | `handle-conversation-message.use-case.ts` `buildSafeHistory` devolve o histórico inteiro ao James do dono; James roda em `PERSONAL` | `handle-conversation-message.use-case.spec.ts` cobre só o não-dono | **confirmado, por decisão do dono** ("James decide sempre") | sem mudança. Conflita com NOUS-004 (ver 6.3). **Resolvido em RM-004** ([decisões](decisoes.md#rm-004)) |
| A5 | Mensagem repetida gera efeito repetido | Entrada sem dedupe por `messageId`; plano com evento idempotente `plan:<hash>`; aprovação com `lockDemand` e checagem de estado; outbox com `idempotencyKey` | `project-management.spec.ts` (plano duplicado, aprovação repetida) | **parcial**: plano e aprovação são idempotentes; a conversa (histórico, James) processa a reentrega de novo | sem mudança. **Resolvido em RM-005** ([decisões](decisoes.md#rm-005)) |
| A6 | Complemento de demanda aberta cria demanda nova | `atlas.handle` só retoma via `pending`; `fingerprint` é o texto exato | — | **confirmado** | **corrigido com mocks**: `findReferencedDemand`/`continueDemand`; fingerprint sem acento/pontuação |
| A7 | Uma única demanda em foco por conversa | `ConversationEntity.pendingPlan` / `pendingProject` (um só) | — | **confirmado** | sem mudança (NOUS-006) |
| A8 | Três regras de aprovação concorrentes | `isExplicitApproval`, `isPlanStillInView` (6 mensagens), `approvesPlan` do James, `shortcut` no Atlas | `handle-conversation-message.use-case.spec.ts`, `project-management.spec.ts` | **confirmado**. "sim" a outra pergunta do James dentro da janela aprova o plano (C29 falha) | **muda e piora C29**: remove a janela; "sim" aprova o plano pendente a qualquer momento se a versão não mudou (ver 6.2) |
| A9 | James sem estado real das demandas | James recebe só 20 mensagens + `pendingPlan`; Atlas recebe 4 falas | — | **confirmado** | sem mudança (NOUS-010) |
| A10 | Limite de turnos | James 15, Supervisor 15, Atlas 2 (5 com ferramentas), Developer 60 | `agent-definition` sem teste de limite | **não verificado**: a auditoria cita estouro no Supervisor; precisa do banco (NOUS-020) | sem mudança |
| A11 | Mensagens com bastidor ("Plano montado" na dúvida técnica, `(medium, developer)`, aberturas repetidas) | `task-progress-message.builder.ts` `buildPlanningProgressText`; `project-plan.builder.ts` `describeTask`; `knowledge/global/communication.md` | `task-progress-message.builder.spec.ts` | **confirmado** | **corrigido com mocks** (`describeTaskForOwner`, supressão na rodada de pergunta) |
| A12 | Complexidade fixa por operação: todo desenvolvimento é `high` | `operation-policy.ts` `policies`; `TaskManager.policy` usa `rules.complexity` | `operation-policy.spec.ts` | **confirmado**: o `AGENT_SUPPORT_MODEL` do PR #6 quase nunca vale para desenvolvimento | **parcial**: complexidade por tarefa do Atlas; sem justificativa nem separação de risco (NOUS-021) |
| A13 | Cancelamento só de plano pendente | `atlas.handle` `cancelPlan` + `discardPending` | `project-management.spec.ts` | **confirmado** | **parcial**: comando `cancela CÓDIGO` para BACKLOG/PLANNING/AWAITING_APPROVAL/TODO sem execução/BLOCKED; não para execução em andamento |
| A14 | Regex concorrentes reinterpretam linguagem livre | `classifyRequest` em `handle-conversation-message` (recover), `atlas.handle`, menções do Slack, `execute-task.use-case`, `TaskManager.identify`; regex `planning`, `software`, `statusQuery`… no Atlas | vários | **confirmado** | sem mudança (NOUS-012) |
| A15 | Mensagens do Slack | `project-execution-message.builder.ts`: textos fixos por etapa, sem chamada ao modelo | `project-step-comment.builder.spec.ts` | **parcial**: não anuncia plano falso, mas publica todo passo (NOUS-015/026) | sem mudança |

## 6. Divergências entre o roadmap e o código ou as decisões vigentes

1. **Local do roadmap.** O arquivo está na raiz (`NOUS-Roadmap-Claude-Code.md`), não em `docs/`, e fora do Git. Ele cita nominalmente o cliente profissional; o repositório é público. **Não deve ser versionado como está.** Opções: manter fora do Git ou versionar uma cópia com nomes fictícios.
2. **Aprovação sem janela (PR #7) × NOUS-013/C29.** Na rodada anterior ficou decidido que "sim" aprova o plano pendente sem prazo, desde que a versão não tenha mudado. O roadmap exige referência inequívoca: um "sim" a outra pergunta ("quer ver um resumo?") não pode aprovar. O PR #7 implementa a decisão anterior e falha C29 de forma mais ampla que a `main`. **Precisa de decisão do dono antes do merge**: manter, ou voltar a exigir que a última pergunta do assistente tenha sido o pedido de aprovação.
3. **Histórico do dono na conta pessoal × NOUS-004.** O dono escolheu que o James veja todo o histórico ("James decide sempre"). O roadmap pede que nenhum conteúdo profissional chegue à conta pessoal. Precisa de decisão: manter a escolha, ou rodar o James na conta de trabalho / filtrar o histórico profissional antes do prompt.
4. **Cancelamento das demandas antigas × Anexo E.** A decisão anterior foi cancelar quatro demandas antigas do projeto profissional. O Anexo E manda só reconciliar e propor, sem cancelar nada. Nenhum cancelamento foi feito.
5. **IDs repetidos.** Os IDs do roadmap (NOUS-001…030) coincidem com os códigos reais das demandas do projeto NOUS no Trello (ex.: a demanda NOUS-002 é a transcrição de áudio). Sugestão: citar o roadmap como `RM-001…RM-030` em commits, cartões e mensagens.
6. **Suíte não hermética.** O roadmap supõe testes offline sem configuração. `task-execution.processor.spec.ts` lê o ambiente na importação e falha sem `AGENT_WORKSPACE_PATH`. Correção pequena, mas é de NOUS-002 (não feita aqui).
7. **`test:e2e` vazio.** O script existe, a configuração procura `*.e2e-spec.ts` e não há nenhum. O roadmap cita testes de integração com banco e fila descartáveis; hoje não existem.
8. **Roadmap já parcialmente atendido.** O PR #7 cobre parte de NOUS-003, 007, 008, 011, 014, 015 e 021 (tabela 5). Quando cada tarefa for executada, ela deve partir do PR #7 integrado (ou rebaseado), validar o que já existe e completar só as lacunas.
9. **Executor já nega escrita em auditoria** (A2). O item 4 de NOUS-003 ("negue a ferramenta") já existe no `policy-engine`. Falta só o registro sanitizado da negação e o teste do caminho legado.

## 7. Riscos que dependem de medição

- Custo real por demanda, rodadas do Reviewer e estouro de turnos do Supervisor (NOUS-020).
- Qualidade das respostas do James e acerto de intenção com o modelo real (avaliação paga, sob autorização).
- Planejamento na conta de trabalho (PR #7) nunca rodou contra a conta real.
- Reentrega do mesmo evento do Baileys: a frequência em produção não foi medida.
