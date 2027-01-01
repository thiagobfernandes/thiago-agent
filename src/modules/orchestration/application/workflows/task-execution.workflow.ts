import { AsyncLocalStorage } from 'node:async_hooks'
import { END, START, StateGraph } from '@langchain/langgraph'
import { Injectable } from '@nestjs/common'
import type { WorkflowStepListenerType } from '../../../../shared/agent-kit/application/workflow/base.workflow.js'
import { BaseWorkflow, CompiledWorkflowGraphType } from '../../../../shared/agent-kit/application/workflow/base.workflow.js'
import { CorrelationContext } from '../../../../shared/observability/context/correlation-context.js'
import { DeveloperAgent, DocumentationAgent, FinalizerAgent, LearningPathArchitectAgent, ReviewerAgent, SupervisorAgent } from '../../../agents/index.js'
import { ArgosAdvisorService } from '../../../argos/index.js'
import { TeamMachineService } from '../../../machine/index.js'
import { TaskExecutionNodeEnum } from '../../domain/enums/task-execution-node.enum.js'
import { TaskContextPort } from '../../domain/ports/task-context.port.js'
import { WorkspaceSnapshotPort } from '../../domain/ports/workspace-snapshot.port.js'
import { listExecutorNodes } from '../routing/track-route.registry.js'
import {
  hasBlockingQuestions,
  MAX_REVIEW_ROUNDS,
  routeAfterDevelopment,
  routeAfterPlanning,
  routeAfterReview,
  UNTRACKED_DEVELOPMENT,
} from '../routing/track-routing.js'
import { buildDeveloperNode } from './nodes/developer.node.js'
import { buildDocumentationNode } from './nodes/documentation.node.js'
import { buildFinalizerNode } from './nodes/finalizer.node.js'
import { buildLearningPathArchitectNode } from './nodes/learning-path-architect.node.js'
import { buildReviewerNode } from './nodes/reviewer.node.js'
import { buildSupervisorNode } from './nodes/supervisor.node.js'
import { buildStepJournalKey, mayStepWrite } from './step-journal-policy.js'
import { findStepShortcut } from './step-shortcuts.js'
import { TaskExecutionState, TaskExecutionStateType } from './task-execution.state.js'
import { buildTrackForOperation, enforceTaskScope } from './task-scope.js'
import { extractOpenReviewIssues } from './task-state.js'
import { buildVisualDeliveryNote, withGeneratedAttachments } from './visual-delivery.js'
import { StepCapabilityEnum, TaskStepWrappers } from './wrappers/task-step-wrappers.js'
import { WorkflowJournal } from './workflow-journal.js'

export {
  buildTrackForOperation,
  buildVisualDeliveryNote,
  extractOpenReviewIssues,
  hasBlockingQuestions,
  MAX_REVIEW_ROUNDS,
  routeAfterDevelopment,
  routeAfterPlanning,
  routeAfterReview,
  TaskExecutionNodeEnum,
  UNTRACKED_DEVELOPMENT,
  withGeneratedAttachments,
}

// Chamado quando a etapa vai mesmo rodar. Etapa que volta pronta do diário não avisa de novo.
export type TaskStepStartListenerType = (nodeName: TaskExecutionNodeEnum, state: TaskExecutionStateType) => Promise<void>

type TaskStepListenersType = { onStep: WorkflowStepListenerType<TaskExecutionStateType>; onStart?: TaskStepStartListenerType }

type TaskExecutionNodeType = (state: TaskExecutionStateType) => Promise<Partial<TaskExecutionStateType>>

type TaskStepDeclarationType = {
  readonly node: TaskExecutionNodeEnum
  readonly capabilities: readonly StepCapabilityEnum[]
  readonly build: () => TaskExecutionNodeType
}

@Injectable()
export class TaskExecutionWorkflow extends BaseWorkflow<TaskExecutionStateType> {
  private readonly wrappers: TaskStepWrappers
  private readonly listeners = new AsyncLocalStorage<TaskStepListenersType>()

  constructor(
    private readonly supervisorAgent: SupervisorAgent,
    private readonly developerAgent: DeveloperAgent,
    private readonly reviewerAgent: ReviewerAgent,
    private readonly documentationAgent: DocumentationAgent,
    private readonly finalizerAgent: FinalizerAgent,
    private readonly learningPathArchitectAgent: LearningPathArchitectAgent,
    private readonly journal?: WorkflowJournal,
    workspaceSnapshot?: WorkspaceSnapshotPort,
    argosAdvisor?: ArgosAdvisorService,
    teamMachine?: TeamMachineService,
    taskContext?: TaskContextPort,
  ) {
    super()
    this.wrappers = new TaskStepWrappers({ workspaceSnapshot, argosAdvisor, teamMachine, taskContext })
  }

  // Os avisos saem de dentro da etapa, não do stream do grafo: a próxima só começa depois de a transição ser gravada, os limites
  // conferidos e o aviso anterior enviado.
  override async run(
    input: Partial<TaskExecutionStateType>,
    id: string,
    onStep?: WorkflowStepListenerType<TaskExecutionStateType>,
    onStart?: TaskStepStartListenerType,
  ) {
    if (!onStep) return super.run(input, id)
    return this.listeners.run({ onStep, onStart }, () => super.run(input, id))
  }

  private async callUntracked(node: TaskExecutionNodeEnum, call: TaskExecutionNodeType, state: TaskExecutionStateType) {
    await this.listeners.getStore()?.onStart?.(node, state)
    const stateUpdate = await call(state)
    await this.listeners.getStore()?.onStep({ nodeName: node, stateUpdate })
    return stateUpdate
  }

  private durable(node: TaskExecutionNodeEnum, call: TaskExecutionNodeType): TaskExecutionNodeType {
    return async (state: TaskExecutionStateType) => {
      const policy = CorrelationContext.get().policy
      if (!this.journal || !state.trelloCardId || !policy) return this.callUntracked(node, call, state)
      const result = await this.journal.run(state.taskId, buildStepJournalKey(node, state), mayStepWrite(node, policy), async () => {
        const shortcut = findStepShortcut(node, state, policy)
        if (shortcut) return shortcut
        await this.listeners.getStore()?.onStart?.(node, state)
        return enforceTaskScope(await call(state), policy)
      })
      await this.listeners.getStore()?.onStep({ nodeName: node, stateUpdate: result })
      return result
    }
  }

  // Cada etapa: o agente e o que ela ganha em volta dele. A ordem de montagem das capacidades é fixa (StepCapabilityEnum).
  private declareSteps(): TaskStepDeclarationType[] {
    const { MACHINE, DELIVERABLES, READING_SNAPSHOT, CHECKED_READINGS, ACCESS, ADVISOR } = StepCapabilityEnum
    return [
      { node: TaskExecutionNodeEnum.SUPERVISOR, capabilities: [MACHINE, READING_SNAPSHOT, ADVISOR], build: () => buildSupervisorNode(this.supervisorAgent) },
      {
        node: TaskExecutionNodeEnum.DEVELOPER,
        capabilities: [MACHINE, DELIVERABLES, CHECKED_READINGS, ACCESS, ADVISOR],
        build: () => buildDeveloperNode(this.developerAgent),
      },
      { node: TaskExecutionNodeEnum.REVIEWER, capabilities: [MACHINE, ADVISOR], build: () => buildReviewerNode(this.reviewerAgent) },
      { node: TaskExecutionNodeEnum.DOCUMENTATION, capabilities: [MACHINE], build: () => buildDocumentationNode(this.documentationAgent) },
      { node: TaskExecutionNodeEnum.FINALIZER, capabilities: [], build: () => buildFinalizerNode(this.finalizerAgent) },
      {
        node: TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT,
        capabilities: [],
        build: () => buildLearningPathArchitectNode(this.learningPathArchitectAgent),
      },
    ]
  }

  // Agente + capacidades declaradas + diário. Etapa sem declaração é grafo mal montado.
  private buildStep(steps: TaskStepDeclarationType[], node: TaskExecutionNodeEnum): TaskExecutionNodeType {
    const step = steps.find((declaration) => declaration.node === node)
    if (!step) throw new Error(`Etapa sem declaração: ${node}`)
    return this.durable(node, this.wrappers.wrap(node, step.capabilities, step.build()))
  }

  // O LangGraph só tipa os nomes das etapas com addNode encadeado: etapa nova entra aqui e em declareSteps.
  protected buildGraph(): CompiledWorkflowGraphType<TaskExecutionStateType> {
    const steps = this.declareSteps()
    return new StateGraph(TaskExecutionState)
      .addNode(TaskExecutionNodeEnum.SUPERVISOR, this.buildStep(steps, TaskExecutionNodeEnum.SUPERVISOR))
      .addNode(TaskExecutionNodeEnum.DEVELOPER, this.buildStep(steps, TaskExecutionNodeEnum.DEVELOPER))
      .addNode(TaskExecutionNodeEnum.REVIEWER, this.buildStep(steps, TaskExecutionNodeEnum.REVIEWER))
      .addNode(TaskExecutionNodeEnum.DOCUMENTATION, this.buildStep(steps, TaskExecutionNodeEnum.DOCUMENTATION))
      .addNode(TaskExecutionNodeEnum.FINALIZER, this.buildStep(steps, TaskExecutionNodeEnum.FINALIZER))
      .addNode(TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT, this.buildStep(steps, TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT))
      .addEdge(START, TaskExecutionNodeEnum.SUPERVISOR)
      .addConditionalEdges(TaskExecutionNodeEnum.SUPERVISOR, (state) => routeAfterPlanning(state), [...listExecutorNodes(), END])
      .addConditionalEdges(TaskExecutionNodeEnum.DEVELOPER, routeAfterDevelopment, [
        TaskExecutionNodeEnum.FINALIZER,
        TaskExecutionNodeEnum.REVIEWER,
        TaskExecutionNodeEnum.SUPERVISOR,
        END,
      ])
      .addConditionalEdges(TaskExecutionNodeEnum.REVIEWER, (state) => routeAfterReview(state), [
        TaskExecutionNodeEnum.DEVELOPER,
        TaskExecutionNodeEnum.DOCUMENTATION,
        TaskExecutionNodeEnum.FINALIZER,
        END,
      ])
      .addEdge(TaskExecutionNodeEnum.DOCUMENTATION, TaskExecutionNodeEnum.FINALIZER)
      .addEdge(TaskExecutionNodeEnum.FINALIZER, END)
      .addEdge(TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT, END)
      .compile()
  }
}
