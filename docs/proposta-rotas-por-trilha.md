# Proposta · Rotas por trilha no grafo de execução

> 31/12/2026. Escrita só com leitura do código em `bedc1e6`. Nenhum arquivo de `src/` foi alterado.
> Objetivo: colocar um agente ou uma trilha nova no fluxo técnico **sem editar o grafo central nem as rotas que já existem**.

## 1. Como está hoje

O grafo (`src/modules/orchestration/application/workflows/task-execution.workflow.ts`, 865 linhas) tem 6 nós fixos:
Supervisor, Developer, Reviewer, Documentation, Finalizer e Learning Path Architect. Existem 6 trilhas
(`ExecutionTrackEnum`), mas o comportamento de cada uma está espalhado em **cinco lugares**:

| O que define a trilha | Onde está hoje |
|---|---|
| Qual trilha a demanda segue | `buildTrackForOperation` (pela `Operation` do Atlas), mais o `studyPlan` lido no `mapOutput` do Supervisor |
| Se exige cartão no Trello | `requiresProjectCard` em `agents/supervisor/execution-track.enum.ts` |
| Quem executa | `routeAfterPlanning` (Developer ou Learning Path Architect) |
| Qual "Developer" executa | cadeia de `if` em `developer.agent.ts:55-58` (Research, TextDelivery, Validation, VisualAsset) |
| O que vem depois | `routeAfterDevelopment` (lista `skipsCodeReview`, caso especial de `VALIDATION`) e `routeAfterReview` |
| Se a etapa pode gravar (diário) | `mayWrite` dentro do `durable()`, fixo para `DEVELOPER` e `DOCUMENTATION` |

Achados:

- **O Developer já são 5 agentes**: uma definição por trilha, escolhida por `if`. Cada trilha nova cresce esse `if`
  e as listas das funções de rota.
- **O `durable()` mistura duas coisas**: o diário da retomada e atalhos de política (`cardOnly`, `confidential`) que
  devolvem planos prontos por nó. Isso deixa o nó com comportamento escondido longe dele.
- **Os embrulhos (`withAdvisor`, `withAccess`, `withMachine`…) são montados à mão** em `buildGraph`, um por nó.

Custo de adicionar hoje, por exemplo uma trilha `messaging` (o Messenger que o review de 19/12 sugeriu para tirar os
envios do Developer): enum, `buildTrackForOperation`, `requiresProjectCard`, `routeAfterPlanning` ou o `if` do
Developer, `routeAfterDevelopment`, `mayWrite` no `durable()`, construtor do workflow, `buildGraph` e o spec de 1051
linhas. São 8 a 9 pontos de edição, quase todos no mesmo arquivo usado pelas outras trilhas.

## 2. Proposta: a trilha vira uma declaração

Cada trilha passa a ser **um arquivo** que declara o que hoje está espalhado. O grafo e as funções de rota leem essas
declarações num registro, sem `if` por trilha.

```ts
// orchestration/application/routing/track-route.type.ts
export type TrackRouteType = {
  track: ExecutionTrackEnum
  // Mesma regra de hoje: grava no workspace só com projeto e cartão confirmados.
  requiresCard: boolean
  // Nó que faz o trabalho. Reaproveita os existentes ou aponta um novo.
  executor: ExecutorNodeEnum
  // Depois do trabalho: revisão de código, direto ao Finalizer, ou fim (o próprio agente escreve a resposta).
  afterWork: AfterWorkEnum // REVIEW | REVIEW_IF_CHANGED | FINALIZE | END
  // Depois da revisão aprovada.
  afterApproval: AfterApprovalEnum // DOCUMENTATION | FINALIZE
}
```

As 6 trilhas de hoje, exatamente com o comportamento atual:

| Trilha | `requiresCard` | `executor` | `afterWork` | `afterApproval` |
|---|---|---|---|---|
| development | sim | DEVELOPER | REVIEW | DOCUMENTATION |
| validation | sim | DEVELOPER (ValidationDefinition) | FINALIZE | — |
| research | não | DEVELOPER (ResearchDefinition) | REVIEW_IF_CHANGED | DOCUMENTATION |
| text_delivery | não | DEVELOPER (TextDeliveryDefinition) | REVIEW_IF_CHANGED | DOCUMENTATION |
| visual_asset | não | DEVELOPER (VisualAssetDefinition) | REVIEW_IF_CHANGED | DOCUMENTATION |
| learning_roadmap | não | LEARNING_PATH_ARCHITECT | END | — |

As funções de rota ficam genéricas e curtas:

```ts
function routeAfterDevelopment(state, routes: TrackRegistry) {
  if (hasBlockingQuestions(state)) return END
  if (findPendingHandoff(state)?.to === HandoffAgentEnum.SUPERVISOR) return SUPERVISOR
  const route = routes.get(state.executionPlan?.track)
  if (!state.trelloCardId && state.developerReport?.changedFiles.length) throw new Error(UNTRACKED_DEVELOPMENT)
  switch (route.afterWork) {
    case AfterWorkEnum.FINALIZE: return FINALIZER
    case AfterWorkEnum.REVIEW_IF_CHANGED: return state.developerReport?.changedFiles.length ? REVIEWER : FINALIZER
    case AfterWorkEnum.END: return END
    default: return REVIEWER
  }
}
```

`buildGraph` monta os nós executores a partir do registro (sem repetir) e calcula as listas de destino das arestas
condicionais. O que é comum (Supervisor, Reviewer, Documentation, Finalizer, perguntas, handoffs, Argos e limite de
revisão) continua igual.

### Como fica adicionar a trilha `messaging`

1. Agente novo (`agents/messenger/`): os 3 arquivos de sempre (definição, classe, tipos) e o registro no módulo.
2. Valor `MESSAGING` no `ExecutionTrackEnum` e a `Operation` que leva a ela.
3. Um arquivo `routing/routes/messaging.route.ts` com a declaração (`executor: MESSENGER`, `afterWork: FINALIZE`).
4. O spec da trilha nova.

Sem tocar em `routeAfter*`, em `buildGraph` nem nas outras trilhas. Um teste do registro falha se uma trilha do enum
ficar sem declaração.

## 3. Arrumações que vêm junto

1. **Atalhos de política fora do `durable()`.** `cardOnly` e `confidential` viram um `StepShortcutPolicy` que o
   nó consulta antes de chamar o agente. O `durable()` passa a cuidar só do diário.
2. **`mayWrite` declarado no nó**, não por nome: cada nó informa `mayWrite(policy)`. Nó novo que grava não depende de
   alguém lembrar de mexer no `durable()`.
3. **Embrulhos declarados por nó.** Cada nó lista as capacidades que usa, por exemplo
   `capabilities: [MACHINE, DELIVERABLES, CHECKED_READINGS, ACCESS, ADVISOR]`. O `buildGraph` compõe na ordem fixa de
   hoje. Ordem errada deixa de ser possível.
4. **O arquivo se divide** por responsabilidade:
   `workflows/task-execution.workflow.ts` (só montagem, ~150 linhas), `workflows/nodes/*.node.ts` (mapInput/mapOutput
   de cada agente), `workflows/wrappers/*.ts`, `routing/` (tipo, registro, rotas e as funções `routeAfter*`).
5. **Uma fonte só para a trilha**: `buildTrackForOperation` e o `studyPlan` passam a consultar o registro
   (`operations` na declaração da trilha), em vez de dois caminhos separados.

## 4. Por que registro e não um subgrafo por trilha

Pensei em um subgrafo do LangGraph por trilha. Não recomendo agora:

- **O diário da retomada usa o nome do nó na chave** (`node:reviewRounds:questionRounds:pergunta`). Subgrafo muda os
  nomes e as tarefas em andamento perderiam a retomada no deploy.
- **Os laços atravessam as trilhas**: Developer ↔ Supervisor (handoff) e Developer ↔ Reviewer (até 3 rodadas) valem
  para várias trilhas. Num subgrafo por trilha, eles ficariam copiados.
- As trilhas de hoje diferem no **caminho**, não na lógica interna. Uma declaração resolve.

Subgrafo passa a valer quando surgir uma trilha com um laço interno próprio (por exemplo, pesquisa com várias rodadas
de busca e síntese). Aí essa trilha declara `executor: SUBGRAPH` e o resto continua igual.

## 5. Fases

Cada fase é um PR pequeno e não muda comportamento até a fase 4.

| Fase | O quê | Como conferir |
|---|---|---|
| 0 | Teste de caracterização: tabela trilha × situação (perguntas, sem cartão, sem arquivos, aprovado, 3ª reprovação) → próximo nó, contra as funções atuais | Passa antes de qualquer mudança |
| 1 | Tipo, registro e as 6 declarações. `routeAfter*` e `requiresProjectCard` passam a ler o registro. Nomes dos nós iguais | Fase 0 e o spec atual (1051 linhas) passam sem edição |
| 2 | O `if` do `developer.agent.ts` vira a tabela `DEVELOPER_DEFINITION_BY_TRACK`, no próprio módulo do Developer | `developer.agent.spec.ts` passa sem edição |
| 3 | Divisão do arquivo, `mayWrite` por nó, capacidades declaradas, atalhos fora do `durable()` | Specs atuais; uma tarefa retomada do diário em ambiente de teste |
| 4 | Primeira trilha nova usando só a declaração (a de mensagens já existe como `text_delivery`; ver Andamento) | Diff da fase não toca `routeAfter*` |

### Andamento (31/12)

- **Fase 0 feita**: `workflows/track-routing.characterization.spec.ts`, 59 casos (trilha × situação → próximo nó). Passou
  contra as funções antigas antes da troca.
- **Fase 1 feita**: `application/routing/` com o tipo, as 6 declarações em `routes/`, o registro
  (`TRACK_ROUTES`, `findTrackRoute`, `requiresProjectCard`, `listExecutorNodes`) e as rotas genéricas. O enum dos nós
  foi para `domain/enums/task-execution-node.enum.ts`, com os mesmos valores. `requiresProjectCard` saiu do módulo
  `agents` (só a orquestração usava). O `task-execution.workflow.ts` reexporta o que os outros arquivos importavam.
  Caracterização, spec do workflow e spec do registro passam; o spec do workflow não foi editado.
- **Fase 2 feita, com uma mudança em relação ao plano**: as variantes do Developer **não** foram para a declaração da
  trilha. Ali a orquestração passaria a conhecer ferramentas, prompt e modelo do agente, e o Developer deixaria de
  escolher a própria variante (o spec dele quebraria). A cadeia de `if` virou a tabela `DEVELOPER_DEFINITION_BY_TRACK`
  em `developer.agent.ts`. Divisão: a declaração da trilha diz o **caminho no grafo**; o agente diz **como trabalha**
  em cada trilha. Trilha nova com agente novo: só a declaração. Trilha nova feita pelo Developer: declaração, a
  definição da variante e uma linha na tabela.
- **Fase 3 feita**: `task-execution.workflow.ts` caiu de 865 para 177 linhas (só montagem: `run`, `durable`, tabela de
  etapas e arestas).
  - Funções puras em `task-state.ts`, `task-messages.ts`, `handoff-updates.ts`, `visual-delivery.ts` e `task-scope.ts`.
  - Cada etapa em `workflows/nodes/*.node.ts`; os embrulhos em `wrappers/task-step-wrappers.ts`, com
    `StepCapabilityEnum`. Cada etapa declara as capacidades em `declareSteps()` e a montagem segue a ordem do enum.
  - Atalhos de política (`cardOnly`, `confidential`) em `step-shortcuts.ts`; quem grava e a chave do diário em
    `step-journal-policy.ts`, com teste travando o formato da chave.
  - Limite do LangGraph: ele só tipa os nomes das etapas com `addNode` encadeado, então etapa nova entra em
    `declareSteps()` **e** numa linha do `buildGraph()`.
  - Retomada: conferida pelos testes de retomada do spec do workflow (RM-025), que usam o `WorkflowJournal` de verdade
    com um banco simulado. Não testei contra Postgres real: o SQL do diário não mudou, só quem monta a chave.
- **Fase 4 adiada (decisão de 31/12)**: a trilha de mensagens já existe. `text_delivery` roda o
  `TextDeliveryDefinition` (modelo econômico, sem ferramentas, 1 turno) e vai direto ao Finalizer, sem Reviewer nem
  Documentation: o P8 do review de 19/12 foi resolvido depois dele. Um agente Messenger agora só trocaria o nome e
  mudaria a chave do diário dessas tarefas. A fase 4 entra com a primeira trilha nova de verdade.

## 6. Riscos

- **Retomada de tarefas em andamento**: manter os valores de `TaskExecutionNodeEnum` e o formato da chave do diário.
  Executor novo ganha nome novo; os de hoje não mudam.
- **Spec grande acoplado a detalhes**: ele usa o workflow pela porta pública (construtor + `run`), o que ajuda. Se a
  fase 1 exigir editar o spec, é sinal de mudança de comportamento: parar e entender.
- **Construtor do workflow**: hoje recebe cada agente. Com executores vindos do registro, os agentes entram por um
  token de injeção (lista de executores) do Nest, e o teste monta a lista com falsos.

## 7. O que esta proposta não resolve

- James (`handle-conversation-message.use-case.ts`, 769 linhas) e Atlas (`atlas.service.ts`, 1321 linhas) continuam
  grandes. Eles decidem **antes** do grafo; enxugá-los é outra frente.
- Avaliação da qualidade das decisões (roteamento do James e do Atlas) continua sem medição.

## Diagramas

Em `docs/diagramas/` (`.excalidraw` para editar, `.png` para ler):

- `nous-arquitetura` — do WhatsApp à entrega, e o que mora em cada arquivo do grafo.
- `nous-grafo` — as etapas, as setas decididas pelas rotas e a tabela das 6 trilhas.
- `nous-casos-de-uso` — o que o dono faz, o que o sistema executa e como quem mantém estende o grafo.

## Veja também

- [Arquitetura](arquitetura.md)
- [Estado da arquitetura do NOUS](estado-arquitetura-nous.md)
- [Review técnico de 19/12](../PROJECT_REVIEW.md), seção 11 ("Rotas como extensão")
