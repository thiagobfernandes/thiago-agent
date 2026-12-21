---
name: new-workflow
description: Cria um workflow LangGraph que orquestra agentes (ex - Supervisor, Developer, Reviewer com loop de correção, Documentation, Finalizer) usando BaseWorkflow e createAgentNode do agent-kit, com estado tipado, roteamento condicional e teste com agentes falsos. Use ao montar ou alterar a orquestração entre agentes.
---

# Novo workflow

Leia antes: `.claude/rules/06-agents-and-workflows.md`. Base: `src/shared/agent-kit/application/workflow/`.

## Passos

1. `application/workflows/<nome>.state.ts` — estado com `Annotation.Root`.
2. `application/workflows/<nome>.workflow.ts` — `@Injectable()`, `extends BaseWorkflow<XxxStateType>`, agentes no construtor.
3. Nós em `enum` local; um `build<Nó>Node()` por nó via `createAgentNode`; roteamento em `route*` puros.
4. Todo loop com limite constante (`MAX_REVIEW_ROUNDS`).
5. Executar via caso de uso (`workflow.run(input, threadId)`), nunca de controller/processor.
6. Registrar o workflow em `providers` do módulo (o módulo importa `AgentsModule`).
7. Teste com agentes falsos.

## Template de estado

```typescript
import { Annotation } from '@langchain/langgraph'
import type { DeveloperOutputType, ExecutionPlanType, ReviewVerdictType } from '../../../agents/index.js'

export const TaskExecutionState = Annotation.Root({
  taskId: Annotation<string>(),
  request: Annotation<string>(),
  workspacePath: Annotation<string>(),
  plan: Annotation<ExecutionPlanType>(),
  developerOutput: Annotation<DeveloperOutputType>(),
  reviewVerdict: Annotation<ReviewVerdictType>(),
  reviewRounds: Annotation<number>({ reducer: (_current, next) => next, default: () => 0 }),
  finalMessage: Annotation<string>(),
  totalCostUsd: Annotation<number>({ reducer: (current, increment) => current + increment, default: () => 0 }),
})

export type TaskExecutionStateType = typeof TaskExecutionState.State
```

## Template de workflow

```typescript
import { END, MemorySaver, START, StateGraph } from '@langchain/langgraph'
import { Injectable } from '@nestjs/common'
import { BaseWorkflow, CompiledWorkflowGraphType } from '../../../../shared/agent-kit/application/workflow/base.workflow.js'
import { createAgentNode } from '../../../../shared/agent-kit/application/workflow/agent-node.factory.js'
import { DeveloperAgent, ReviewerAgent, SupervisorAgent } from '../../../agents/index.js'
import { TaskExecutionState, TaskExecutionStateType } from './task-execution.state.js'

const MAX_REVIEW_ROUNDS = 3

enum TaskExecutionNodeEnum {
  SUPERVISOR = 'supervisor',
  DEVELOPER = 'developer',
  REVIEWER = 'reviewer',
}

@Injectable()
export class TaskExecutionWorkflow extends BaseWorkflow<TaskExecutionStateType> {
  constructor(
    private readonly supervisorAgent: SupervisorAgent,
    private readonly developerAgent: DeveloperAgent,
    private readonly reviewerAgent: ReviewerAgent,
  ) {
    super()
  }

  protected buildGraph(): CompiledWorkflowGraphType<TaskExecutionStateType> {
    return new StateGraph(TaskExecutionState)
      .addNode(TaskExecutionNodeEnum.SUPERVISOR, this.buildSupervisorNode())
      .addNode(TaskExecutionNodeEnum.DEVELOPER, this.buildDeveloperNode())
      .addNode(TaskExecutionNodeEnum.REVIEWER, this.buildReviewerNode())
      .addEdge(START, TaskExecutionNodeEnum.SUPERVISOR)
      .addEdge(TaskExecutionNodeEnum.SUPERVISOR, TaskExecutionNodeEnum.DEVELOPER)
      .addEdge(TaskExecutionNodeEnum.DEVELOPER, TaskExecutionNodeEnum.REVIEWER)
      .addConditionalEdges(TaskExecutionNodeEnum.REVIEWER, (state) => this.routeAfterReview(state), [TaskExecutionNodeEnum.DEVELOPER, END])
      .compile({ checkpointer: new MemorySaver() })
  }

  private routeAfterReview(state: TaskExecutionStateType): TaskExecutionNodeEnum | typeof END {
    if (state.reviewVerdict.approved || state.reviewRounds >= MAX_REVIEW_ROUNDS) {
      return END
    }
    return TaskExecutionNodeEnum.DEVELOPER
  }

  private buildSupervisorNode() {
    return createAgentNode({
      agent: this.supervisorAgent,
      mapContext: (state: TaskExecutionStateType) => ({ taskId: state.taskId, workspacePath: state.workspacePath }),
      mapInput: (state) => ({ request: state.request }),
      mapOutput: (result) => ({ plan: result.output, totalCostUsd: result.costUsd }),
    })
  }

  private buildReviewerNode() {
    return createAgentNode({
      agent: this.reviewerAgent,
      mapContext: (state: TaskExecutionStateType) => ({ taskId: state.taskId, workspacePath: state.workspacePath }),
      mapInput: (state) => ({ request: state.request, developerSummary: state.developerOutput.summary, changedFiles: state.developerOutput.changedFiles }),
      mapOutput: (result, state) => ({ reviewVerdict: result.output, reviewRounds: state.reviewRounds + 1, totalCostUsd: result.costUsd }),
    })
  }

  // buildDeveloperNode: mesmo formato, passando reviewIssues: state.reviewVerdict?.issues ?? []
}
```

## Template de teste

```typescript
function fakeAgent<Agent>(outputs: unknown[]): Agent {
  const execute = vi.fn()
  for (const output of outputs) {
    execute.mockResolvedValueOnce({ output, sessionId: 'session', costUsd: 0.5, turns: 1, durationMs: 1 })
  }
  return { execute } as unknown as Agent
}

it('should send the work back to the developer when the reviewer rejects it', async () => {
  const developerAgent = fakeAgent<DeveloperAgent>([{ summary: 'v1', changedFiles: [] }, { summary: 'v2', changedFiles: [] }])
  const workflow = new TaskExecutionWorkflow(
    fakeAgent<SupervisorAgent>([{ summary: 'plano', steps: [], acceptanceCriteria: [] }]),
    developerAgent,
    fakeAgent<ReviewerAgent>([{ approved: false, issues: ['falta teste'] }, { approved: true, issues: [] }]),
  )

  const finalState = await workflow.run({ taskId: 't1', request: 'criar endpoint', workspacePath: '/tmp/ws' }, 't1')

  expect(developerAgent.execute).toHaveBeenCalledTimes(2)
  expect(finalState.reviewRounds).toBe(2)
})
```
