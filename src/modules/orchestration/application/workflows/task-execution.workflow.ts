import { AsyncLocalStorage } from 'node:async_hooks'
import { WorkflowJournal } from './workflow-journal.js'
import { CorrelationContext } from '../../../../shared/observability/context/correlation-context.js'
import { Operation, policies } from '../../../../shared/agent-kit/domain/operation-policy.js'
import type { WorkflowStepListenerType } from '../../../../shared/agent-kit/application/workflow/base.workflow.js'
import { END, START, StateGraph } from '@langchain/langgraph'
import { Injectable } from '@nestjs/common'
import type { AgentRunContextType } from '../../../../shared/agent-kit/domain/agent-execution.type.js'
import { createAgentNode } from '../../../../shared/agent-kit/application/workflow/agent-node.factory.js'
import { BaseWorkflow, CompiledWorkflowGraphType } from '../../../../shared/agent-kit/application/workflow/base.workflow.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import {
  DeveloperAgent,
  DocumentationAgent,
  ExecutionTrackEnum,
  FinalizerAgent,
  LearningPathArchitectAgent,
  ReviewerAgent,
  SupervisorAgent,
} from '../../../agents/index.js'
import type { DocumentationReportType, ReviewIssueType, ReviewVerdictType } from '../../../agents/index.js'
import { assessDeveloperVerification, buildVerificationNote } from './developer-verification.js'
import { WorkspaceSnapshotPort } from '../../domain/ports/workspace-snapshot.port.js'
import { TaskExecutionState, TaskExecutionStateType } from './task-execution.state.js'

export const UNTRACKED_DEVELOPMENT = 'O desenvolvimento precisa de um plano aprovado e de um cartão confirmado no Trello.'
export const MAX_REVIEW_ROUNDS = 3
export const MAX_TECHNICAL_QUESTION_ROUNDS = 2

type TaskExecutionNodeType = (state: TaskExecutionStateType) => Promise<Partial<TaskExecutionStateType>>

export enum TaskExecutionNodeEnum {
  SUPERVISOR = 'supervisor',
  DEVELOPER = 'developer',
  REVIEWER = 'reviewer',
  DOCUMENTATION = 'documentation',
  FINALIZER = 'finalizer',
  LEARNING_PATH_ARCHITECT = 'learning_path_architect',
}

@Injectable()
export class TaskExecutionWorkflow extends BaseWorkflow<TaskExecutionStateType> {
  constructor(
    private readonly supervisorAgent: SupervisorAgent,
    private readonly developerAgent: DeveloperAgent,
    private readonly reviewerAgent: ReviewerAgent,
    private readonly documentationAgent: DocumentationAgent,
    private readonly finalizerAgent: FinalizerAgent,
    private readonly learningPathArchitectAgent: LearningPathArchitectAgent,
    private readonly journal?: WorkflowJournal,
    private readonly workspaceSnapshot?: WorkspaceSnapshotPort,
  ) {
    super()
  }

  private readonly listener = new AsyncLocalStorage<WorkflowStepListenerType<TaskExecutionStateType>>()

  override async run(input: Partial<TaskExecutionStateType>, id: string, onStep?: WorkflowStepListenerType<TaskExecutionStateType>) {
    if (!this.journal || !input.trelloCardId || !onStep) return super.run(input, id, onStep)
    // A próxima etapa só pode começar depois de persistir a transição e conferir os limites.
    return this.listener.run(onStep, () => super.run(input, id))
  }

  private durable(node: TaskExecutionNodeEnum, call: (state: TaskExecutionStateType) => Promise<Partial<TaskExecutionStateType>>) {
    return async (state: TaskExecutionStateType) => {
      const policy = CorrelationContext.get().policy
      if (!this.journal || !state.trelloCardId || !policy) return call(state)
      const key = [node, state.reviewRounds, state.questionRounds, Boolean(state.developerReport?.technicalQuestion)].join(':')
      const access = policies[policy.operation].access
      const mayWrite =
        node === TaskExecutionNodeEnum.DOCUMENTATION ||
        (node === TaskExecutionNodeEnum.DEVELOPER && (access === 'write' || access === 'docs' || !!policy.fetch))
      const result = await this.journal.run(state.taskId, key, mayWrite, async () => {
        if (policy.operation === Operation.Management && policy.cardOnly) {
          const summary = 'Cartão confirmado no Trello · ' + state.trelloCardId
          if (node === TaskExecutionNodeEnum.SUPERVISOR)
            return {
              executionPlan: { track: ExecutionTrackEnum.TEXT_DELIVERY, summary, steps: [], affectedPaths: [], acceptanceCriteria: [], blockingQuestions: [] },
              totalCostUsd: 0,
            }
          if (node === TaskExecutionNodeEnum.DEVELOPER) return { developerReport: { summary, changedFiles: [] }, totalCostUsd: 0 }
          return { finalMessage: summary, totalCostUsd: 0 }
        }
        if (node === TaskExecutionNodeEnum.SUPERVISOR && policy.confidential && !policies[policy.operation].technical) {
          const questions =
            policy.operation === Operation.Management
              ? ['Cartão confirmado. O escopo gerencial restrito exige tratamento local. Nenhuma alteração externa adicional foi executada.']
              : ['A prospecção requer dados públicos. Remova informações restritas do escopo.']
          return {
            executionPlan: {
              track: ExecutionTrackEnum.RESEARCH,
              summary: 'Escopo restrito',
              steps: [],
              affectedPaths: [],
              acceptanceCriteria: [],
              blockingQuestions: questions,
            },
            finalMessage: questions[0],
            totalCostUsd: 0,
          }
        }
        if (node === TaskExecutionNodeEnum.FINALIZER && policy.confidential)
          return {
            finalMessage: [
              state.developerReport?.summary,
              ...extractOpenReviewIssues(state).map((issue) => issue.detail),
              state.documentationReport?.summary,
              buildStateVerificationNote(state),
            ]
              .filter(Boolean)
              .join('\n'),
            totalCostUsd: 0,
          }
        const output = await call(state)
        if (output.executionPlan)
          output.executionPlan = {
            ...output.executionPlan,
            track: access === 'write' || access === 'docs' ? ExecutionTrackEnum.DEVELOPMENT : ExecutionTrackEnum.RESEARCH,
          }
        if (output.developerReport?.changedFiles.length && access !== 'write' && access !== 'docs') throw Error('Alteração fora do escopo autorizado')
        return output
      })
      await this.listener.getStore()?.({ nodeName: node, stateUpdate: result })
      return result
    }
  }

  protected buildGraph(): CompiledWorkflowGraphType<TaskExecutionStateType> {
    return new StateGraph(TaskExecutionState)
      .addNode(TaskExecutionNodeEnum.SUPERVISOR, this.durable(TaskExecutionNodeEnum.SUPERVISOR, this.withReadingSnapshot(this.buildSupervisorNode())))
      .addNode(TaskExecutionNodeEnum.DEVELOPER, this.durable(TaskExecutionNodeEnum.DEVELOPER, this.withCheckedReadings(this.buildDeveloperNode())))
      .addNode(TaskExecutionNodeEnum.REVIEWER, this.durable(TaskExecutionNodeEnum.REVIEWER, this.buildReviewerNode()))
      .addNode(TaskExecutionNodeEnum.DOCUMENTATION, this.durable(TaskExecutionNodeEnum.DOCUMENTATION, this.buildDocumentationNode()))
      .addNode(TaskExecutionNodeEnum.FINALIZER, this.durable(TaskExecutionNodeEnum.FINALIZER, this.buildFinalizerNode()))
      .addNode(
        TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT,
        this.durable(TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT, this.buildLearningPathArchitectNode()),
      )
      .addEdge(START, TaskExecutionNodeEnum.SUPERVISOR)
      .addConditionalEdges(TaskExecutionNodeEnum.SUPERVISOR, (state) => routeAfterPlanning(state), [
        TaskExecutionNodeEnum.DEVELOPER,
        TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT,
        END,
      ])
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

  // O Supervisor já leu os arquivos do plano. O hash deles vai junto com o plano para o Developer saber o que mudou.
  private withReadingSnapshot(node: TaskExecutionNodeType): TaskExecutionNodeType {
    return async (state) => {
      const update = await node(state)
      const readingPaths = update.executionPlan?.readings?.map((reading) => reading.path) ?? []
      if (!readingPaths.length || !this.workspaceSnapshot || !state.workspacePath) return update
      return { ...update, readingSnapshot: await this.workspaceSnapshot.fingerprint(state.workspacePath, readingPaths) }
    }
  }

  private withCheckedReadings(node: TaskExecutionNodeType): TaskExecutionNodeType {
    return async (state) => node({ ...state, supervisorReadings: await this.checkReadings(state) })
  }

  private async checkReadings(state: TaskExecutionStateType) {
    const readings = state.executionPlan?.readings ?? []
    if (!readings.length || !this.workspaceSnapshot || !state.workspacePath || !state.readingSnapshot) return readings
    const current = await this.workspaceSnapshot.fingerprint(
      state.workspacePath,
      readings.map((reading) => reading.path),
    )
    return readings.map((reading) => ({ ...reading, changedSincePlan: isReadingChanged(state.readingSnapshot, current, reading.path) }))
  }

  private buildSupervisorNode() {
    return createAgentNode({
      agent: this.supervisorAgent,
      mapContext: buildAgentContext,
      mapInput: (state: TaskExecutionStateType) => ({
        request: state.developerReport?.technicalQuestion
          ? [
              state.request,
              'Dúvida técnica do Developer (sem autorização adicional). Responda nos passos do plano. Preserve o escopo aprovado.',
              state.developerReport.technicalQuestion,
            ].join('\n')
          : state.request,
      }),
      mapOutput: (result, state) => {
        const followUp = !!state.developerReport?.technicalQuestion
        const plan = followUp && state.executionPlan ? { ...result.output, track: state.executionPlan.track } : result.output
        if (plan.track === ExecutionTrackEnum.DEVELOPMENT && !state.trelloCardId && !plan.blockingQuestions.length) {
          return {
            needsProjectPlan: true,
            executionPlan: { ...plan, blockingQuestions: [UNTRACKED_DEVELOPMENT] },
            totalCostUsd: result.costUsd,
            finalMessage: UNTRACKED_DEVELOPMENT,
          }
        }
        return {
          needsProjectPlan: false,
          executionPlan: plan,
          questionRounds: state.questionRounds + Number(followUp),
          totalCostUsd: result.costUsd,
          ...buildQuestionsMessage(plan.blockingQuestions, followUp),
        }
      },
    })
  }

  private buildDeveloperNode() {
    return createAgentNode({
      agent: this.developerAgent,
      mapContext: buildAgentContext,
      mapInput: (state: TaskExecutionStateType) => ({
        request: state.request,
        executionPlan: requireStateField(state.executionPlan, 'executionPlan'),
        reviewIssues: state.reviewVerdict?.issues ?? [],
        supervisorReadings: state.supervisorReadings,
      }),
      mapOutput: (result, state) => ({
        developerReport: result.output,
        totalCostUsd: result.costUsd,
        ...buildEscalatedQuestion(extractTechnicalQuestion(result.output), state),
      }),
    })
  }

  private buildReviewerNode() {
    return createAgentNode({
      agent: this.reviewerAgent,
      mapContext: buildAgentContext,
      mapInput: (state: TaskExecutionStateType) => {
        const developerReport = requireStateField(state.developerReport, 'developerReport')
        return {
          request: state.request,
          executionPlan: requireStateField(state.executionPlan, 'executionPlan'),
          developerSummary: developerReport.summary,
          changedFiles: developerReport.changedFiles,
          developerVerification: developerReport.verification,
          reviewResponses: developerReport.reviewResponses,
        }
      },
      mapOutput: (result, state) => ({
        reviewVerdict: result.output,
        reviewRounds: state.reviewRounds + 1,
        totalCostUsd: result.costUsd,
        ...buildDisputeQuestion(result.output, state),
      }),
    })
  }

  private buildDocumentationNode() {
    return createAgentNode({
      agent: this.documentationAgent,
      mapContext: buildAgentContext,
      mapInput: (state: TaskExecutionStateType) => {
        const developerReport = requireStateField(state.developerReport, 'developerReport')
        return {
          request: state.request,
          developerSummary: developerReport.summary,
          changedFiles: developerReport.changedFiles,
        }
      },
      mapOutput: (result) => ({ documentationReport: result.output, totalCostUsd: result.costUsd }),
    })
  }

  private buildFinalizerNode() {
    return createAgentNode({
      agent: this.finalizerAgent,
      mapContext: buildAgentContext,
      mapInput: (state: TaskExecutionStateType) => {
        const developerReport = requireStateField(state.developerReport, 'developerReport')
        return {
          request: state.request,
          developerSummary: developerReport.summary,
          changedFiles: developerReport.changedFiles,
          openReviewIssues: extractOpenReviewIssues(state),
          documentationSummary: buildDocumentationSummary(state.documentationReport),
          verificationNote: buildStateVerificationNote(state),
        }
      },
      // O aviso sai do backend, não do modelo: entrega sem verificação nunca aparece como validada.
      mapOutput: (result, state) => ({
        finalMessage: [result.output, buildStateVerificationNote(state)].filter(Boolean).join('\n\n'),
        totalCostUsd: result.costUsd,
      }),
    })
  }

  // Roadmap não passa por Reviewer/Documentation/Finalizer: não altera código e o próprio agente escreve a resposta.
  private buildLearningPathArchitectNode() {
    return createAgentNode({
      agent: this.learningPathArchitectAgent,
      mapContext: buildAgentContext,
      mapInput: (state: TaskExecutionStateType) => ({
        request: state.request,
        executionPlan: requireStateField(state.executionPlan, 'executionPlan'),
      }),
      mapOutput: (result) => ({ learningRoadmapReport: result.output, finalMessage: result.output.reply, totalCostUsd: result.costUsd }),
    })
  }
}

function routeAfterPlanning(state: TaskExecutionStateType): TaskExecutionNodeEnum.DEVELOPER | TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT | typeof END {
  if (hasBlockingQuestions(state) || (state.executionPlan?.track === ExecutionTrackEnum.DEVELOPMENT && !state.trelloCardId)) return END
  if (state.executionPlan?.track === ExecutionTrackEnum.LEARNING_ROADMAP) return TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT
  return TaskExecutionNodeEnum.DEVELOPER
}

function routeAfterDevelopment(state: TaskExecutionStateType): TaskExecutionNodeEnum | typeof END {
  if (hasBlockingQuestions(state)) return END
  if (state.developerReport?.technicalQuestion) return TaskExecutionNodeEnum.SUPERVISOR
  const track = state.executionPlan?.track
  const skipsCodeReview = track === ExecutionTrackEnum.TEXT_DELIVERY || track === ExecutionTrackEnum.RESEARCH
  if (!state.trelloCardId && state.developerReport?.changedFiles.length) throw new Error(UNTRACKED_DEVELOPMENT)
  if (skipsCodeReview && state.developerReport?.changedFiles.length === 0) return TaskExecutionNodeEnum.FINALIZER
  return TaskExecutionNodeEnum.REVIEWER
}

function routeAfterReview(state: TaskExecutionStateType): TaskExecutionNodeEnum | typeof END {
  if (isReviewApproved(state)) return TaskExecutionNodeEnum.DOCUMENTATION
  if (hasBlockingQuestions(state)) return END
  if (state.reviewRounds >= (state.reviewRoundLimit ?? MAX_REVIEW_ROUNDS)) return TaskExecutionNodeEnum.FINALIZER
  return TaskExecutionNodeEnum.DEVELOPER
}

export function hasBlockingQuestions(state: TaskExecutionStateType): boolean {
  return (state.executionPlan?.blockingQuestions ?? []).length > 0
}

function buildQuestionsMessage(blockingQuestions: string[], duringExecution = false): Pick<TaskExecutionStateType, 'finalMessage'> | Record<string, never> {
  if (blockingQuestions.length === 0) return {}
  const questionLines = blockingQuestions.map((blockingQuestion) => `- ${blockingQuestion}`).join('\n')
  const opening = duringExecution ? 'Parei no meio da execução porque preciso de uma decisão sua:' : 'Antes de mexer no código, preciso que você me responda:'
  return { finalMessage: `${opening}\n${questionLines}` }
}

// Dúvidas técnicas ficam entre Developer e Supervisor até MAX_TECHNICAL_QUESTION_ROUNDS. Passou disso, a dúvida vira uma única
// decisão do dono (bloqueio), em vez de falha genérica ou de mais um aviso de plano.
function buildEscalatedQuestion(
  technicalQuestion: string | undefined,
  state: TaskExecutionStateType,
): Partial<Pick<TaskExecutionStateType, 'executionPlan' | 'finalMessage'>> {
  if (!technicalQuestion || state.questionRounds < MAX_TECHNICAL_QUESTION_ROUNDS || !state.executionPlan) return {}
  return { executionPlan: { ...state.executionPlan, blockingQuestions: [technicalQuestion] }, ...buildQuestionsMessage([technicalQuestion], true) }
}

// O Developer contestou com evidência e o Reviewer manteve o ponto no mesmo arquivo: mais rodadas só gastariam orçamento.
// A divergência vira uma pergunta objetiva ao responsável técnico, com as duas posições.
function buildDisputeQuestion(
  reviewVerdict: ReviewVerdictType,
  state: TaskExecutionStateType,
): Partial<Pick<TaskExecutionStateType, 'executionPlan' | 'finalMessage'>> {
  const disputedResponses = (state.developerReport?.reviewResponses ?? []).filter((reviewResponse) => reviewResponse.decision === 'disputed')
  const persistingIssues = reviewVerdict.approved
    ? []
    : reviewVerdict.issues.filter((reviewIssue) => disputedResponses.some((reviewResponse) => reviewResponse.file === reviewIssue.file))
  if (!persistingIssues.length || !state.executionPlan) return {}
  const positions = persistingIssues.flatMap((reviewIssue) => {
    const reviewResponse = disputedResponses.find((disputedResponse) => disputedResponse.file === reviewIssue.file)
    const alternative = reviewResponse?.alternative ? ` Alternativa proposta: ${reviewResponse.alternative}` : ''
    return [`${reviewIssue.file} · Reviewer: ${reviewIssue.detail}`, `${reviewIssue.file} · Developer: ${reviewResponse?.evidence ?? ''}${alternative}`]
  })
  const question = ['Developer e Reviewer não chegaram a acordo. Qual caminho sigo: o do Reviewer, o do Developer ou outro?', ...positions].join('\n')
  return { executionPlan: { ...state.executionPlan, blockingQuestions: [question] }, ...buildQuestionsMessage([question], true) }
}

function buildStateVerificationNote(state: TaskExecutionStateType): string | undefined {
  return buildVerificationNote(assessDeveloperVerification(state.developerReport, state.executionPlan))
}

export function extractOpenReviewIssues(state: TaskExecutionStateType): ReviewIssueType[] {
  if (isReviewApproved(state)) return []
  return state.reviewVerdict?.issues ?? []
}

function isReviewApproved(state: TaskExecutionStateType): boolean {
  return state.reviewVerdict?.approved ?? false
}

// No caminho de task esses campos já foram preenchidos pelos nós anteriores; a ausência indica grafo mal montado.
function requireStateField<Value>(value: Value | undefined, field: string): Value {
  if (value === undefined) {
    throw new DomainException('task-execution-workflow', 'invalid state', `${field} is missing`, ExceptionStatusEnum.INTERNAL)
  }
  return value
}

function buildAgentContext(state: TaskExecutionStateType): AgentRunContextType {
  return { taskId: state.taskId, workspacePath: state.workspacePath }
}

// Os perfis de pesquisa e de envio de texto não têm dúvida técnica no relatório.
function extractTechnicalQuestion(developerOutput: object): string | undefined {
  return 'technicalQuestion' in developerOutput && typeof developerOutput.technicalQuestion === 'string' ? developerOutput.technicalQuestion : undefined
}

// Proposta de decisão técnica vai para a mensagem final como pergunta ao dono; o registro só acontece no repositório autorizado.
function buildDocumentationSummary(documentationReport: DocumentationReportType | undefined): string {
  if (!documentationReport) return 'Sem documentação para atualizar.'
  const decisionProposals = documentationReport.decisionProposals ?? []
  if (!decisionProposals.length) return documentationReport.summary
  return [
    documentationReport.summary,
    'Decisões técnicas para você decidir se registra:',
    ...decisionProposals.map((decisionProposal) => '- ' + decisionProposal),
  ].join('\n')
}

// Sem hash no plano ou agora (arquivo novo, apagado, protegido): não dá para afirmar que está igual.
function isReadingChanged(snapshot: Record<string, string> | undefined, current: Record<string, string>, readingPath: string): boolean | undefined {
  const before = snapshot?.[readingPath]
  if (!before) return undefined
  return before !== current[readingPath]
}
