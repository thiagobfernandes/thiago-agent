import { Logger } from '@nestjs/common'
import { LogEventEnum } from '../../../../../shared/observability/logger/log-event.enum.js'
import type { ExecutionPlanType } from '../../../../agents/index.js'
import type { AdvisorResolutionType, ArgosAdvisorService } from '../../../../argos/index.js'
import type { TeamMachineService } from '../../../../machine/index.js'
import { TaskExecutionNodeEnum } from '../../../domain/enums/task-execution-node.enum.js'
import type { TaskContextPort } from '../../../domain/ports/task-context.port.js'
import type { WorkspaceSnapshotPort } from '../../../domain/ports/workspace-snapshot.port.js'
import { TaskAccessResolver, buildAccessFailureQuestion, extractAccessRequest, extractAdvisorPaths } from '../task-access.js'
import type { AccessRequestType, AccessResolutionType } from '../task-access.js'
import type { TaskExecutionStateType } from '../task-execution.state.js'
import { buildBlockedQuestion, buildQuestionsMessage, withAdvisorAnswers } from '../task-messages.js'
import { isReadingChanged, mergeDeveloperWork } from '../task-state.js'
import { buildFinalArtAttachments, extractFinalArt } from '../visual-delivery.js'

type TaskExecutionNodeType = (state: TaskExecutionStateType) => Promise<Partial<TaskExecutionStateType>>

// Consultas ao Argos por execução: depois disso a dúvida é mesmo do dono.
const MAX_ADVISOR_ROUNDS = 2
// Rodadas em que o sistema resolve falta de acesso do Developer antes de a pergunta ir ao dono.
const MAX_ACCESS_ROUNDS = 2

export type TaskStepServicesType = {
  workspaceSnapshot?: WorkspaceSnapshotPort
  argosAdvisor?: ArgosAdvisorService
  teamMachine?: TeamMachineService
  taskContext?: TaskContextPort
}

// O que uma etapa ganha em volta do agente. A ordem do enum é a ordem de montagem, de dentro para fora.
export enum StepCapabilityEnum {
  MACHINE = 'machine',
  DELIVERABLES = 'deliverables',
  READING_SNAPSHOT = 'reading_snapshot',
  CHECKED_READINGS = 'checked_readings',
  ACCESS = 'access',
  ADVISOR = 'advisor',
}

const CAPABILITY_ORDER = Object.values(StepCapabilityEnum)

export class TaskStepWrappers {
  // Mesmo contexto de log de antes da divisão do workflow.
  private readonly logger = new Logger('TaskExecutionWorkflow')
  private readonly workspaceSnapshot?: WorkspaceSnapshotPort
  private readonly argosAdvisor?: ArgosAdvisorService
  private readonly teamMachine?: TeamMachineService
  private readonly taskContext?: TaskContextPort

  constructor(services: TaskStepServicesType) {
    this.workspaceSnapshot = services.workspaceSnapshot
    this.argosAdvisor = services.argosAdvisor
    this.teamMachine = services.teamMachine
    this.taskContext = services.taskContext
  }

  // Monta as capacidades declaradas sempre na mesma ordem, qualquer que seja a ordem da lista.
  wrap(nodeName: TaskExecutionNodeEnum, capabilities: readonly StepCapabilityEnum[], node: TaskExecutionNodeType): TaskExecutionNodeType {
    return CAPABILITY_ORDER.filter((capability) => capabilities.includes(capability)).reduce(
      (wrapped, capability) => this.applyCapability(nodeName, capability, wrapped),
      node,
    )
  }

  private applyCapability(nodeName: TaskExecutionNodeEnum, capability: StepCapabilityEnum, node: TaskExecutionNodeType): TaskExecutionNodeType {
    if (capability === StepCapabilityEnum.MACHINE) return this.withMachine(node)
    if (capability === StepCapabilityEnum.DELIVERABLES) return this.withDeliverables(node)
    if (capability === StepCapabilityEnum.READING_SNAPSHOT) return this.withReadingSnapshot(node)
    if (capability === StepCapabilityEnum.CHECKED_READINGS) return this.withCheckedReadings(node)
    if (capability === StepCapabilityEnum.ACCESS) return this.withAccess(node)
    return this.withAdvisor(nodeName, node)
  }

  // Antes de a pergunta parar a tarefa, o Argos tenta responder a parte técnica. Resolvida, o mesmo agente continua com a resposta
  // (no desacordo da revisão, quem continua é o Developer). O que sobrar vai para o dono com o que o Argos apurou.
  withAdvisor(nodeName: TaskExecutionNodeEnum, node: TaskExecutionNodeType): TaskExecutionNodeType {
    return async (state) => {
      const update = await node(state)
      const blockedPlan = update.executionPlan
      if (!this.argosAdvisor || !blockedPlan?.blockingQuestions.length || !state.trelloCardId || state.advisorRounds >= MAX_ADVISOR_ROUNDS) return update
      // Autorizar comando é só do dono: o Argos nem é consultado.
      const advice = await this.argosAdvisor.advise({
        taskId: state.taskId,
        workspacePath: state.workspacePath,
        readablePaths: state.readablePaths ?? [],
        request: withAdvisorAnswers(state.request, state),
        planSummary: blockedPlan.summary,
        askedBy: nodeName,
        questions: blockedPlan.blockingQuestions,
      })
      if (!advice) return update
      const advisorRounds = state.advisorRounds + 1
      const totalCostUsd = (update.totalCostUsd ?? 0) + advice.costUsd
      if (advice.pending.length) {
        const duringExecution = nodeName !== TaskExecutionNodeEnum.SUPERVISOR || state.questionRounds > 0
        return {
          ...update,
          executionPlan: { ...blockedPlan, blockingQuestions: advice.pending },
          ...buildQuestionsMessage(advice.pending, duringExecution),
          advisorAnswers: advice.resolved,
          advisorRounds,
          totalCostUsd,
        }
      }
      if (nodeName === TaskExecutionNodeEnum.REVIEWER) {
        const { executionPlan: _blockedPlan, finalMessage: _question, ...reviewUpdate } = update
        return { ...reviewUpdate, advisorAnswers: advice.resolved, advisorRounds, totalCostUsd }
      }
      const accessGrants = await this.importAdvisorPaths(state, advice.resolved)
      const continued = await node({
        ...state,
        advisorAnswers: [...state.advisorAnswers, ...advice.resolved],
        accessGrants: [...state.accessGrants, ...accessGrants],
      })
      return {
        ...continued,
        ...mergeDeveloperWork(update, continued),
        accessGrants,
        advisorAnswers: advice.resolved,
        advisorRounds,
        totalCostUsd: totalCostUsd + (continued.totalCostUsd ?? 0),
      }
    }
  }

  // Falta de acesso não vai ao dono: o sistema copia os arquivos ou pede ao Hermes e o Developer roda de novo com o resultado.
  // Só quando o sistema não consegue (ou esgota as rodadas) a pergunta segue, com o que foi tentado.
  withAccess(node: TaskExecutionNodeType): TaskExecutionNodeType {
    return async (state) => {
      let update = await node(state)
      let current = state
      const accessGrants: string[] = []
      let totalCostUsd = update.totalCostUsd ?? 0
      let accessRequest = extractAccessRequest(update.developerReport)
      while (accessRequest && current.trelloCardId && current.executionPlan && current.accessRounds < MAX_ACCESS_ROUNDS) {
        const accessResolution = await this.resolveAccessSafely(current, accessRequest)
        current = { ...current, accessRounds: current.accessRounds + 1 }
        if (!accessResolution.granted)
          return {
            ...update,
            ...buildBlockedQuestion(buildAccessFailureQuestion(accessRequest, accessResolution.note), current.executionPlan as ExecutionPlanType),
            accessGrants,
            accessRounds: current.accessRounds,
            totalCostUsd,
          }
        accessGrants.push(accessResolution.note)
        current = { ...current, accessGrants: [...current.accessGrants, accessResolution.note] }
        const continued = await node(current)
        totalCostUsd += continued.totalCostUsd ?? 0
        update = { ...continued, ...mergeDeveloperWork(update, continued) }
        accessRequest = extractAccessRequest(update.developerReport)
      }
      return { ...update, accessGrants, accessRounds: current.accessRounds, totalCostUsd }
    }
  }

  private async resolveAccessSafely(state: TaskExecutionStateType, accessRequest: AccessRequestType): Promise<AccessResolutionType> {
    try {
      const accessResolution = await new TaskAccessResolver(this.taskContext).resolve({
        workspacePath: state.workspacePath,
        readablePaths: state.readablePaths ?? [],
        role: TaskExecutionNodeEnum.DEVELOPER,
        accessRequest,
      })
      this.logger.log({
        event: LogEventEnum.TASK_ACCESS_RESOLVED,
        granted: accessResolution.granted,
        paths: accessRequest.paths.length,
        commands: accessRequest.commands.length,
      })
      return accessResolution
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.TASK_ACCESS_FAILED, error })
      return { granted: false, note: 'A tentativa do sistema falhou.' }
    }
  }

  private async importAdvisorPaths(state: TaskExecutionStateType, advisorResolutions: AdvisorResolutionType[]): Promise<string[]> {
    const paths = extractAdvisorPaths(advisorResolutions, state.workspacePath)
    if (!paths.length || !this.taskContext) return []
    const accessResolution = await this.resolveAccessSafely(state, { reason: 'Arquivos citados pelo Argos', paths, commands: [] })
    return accessResolution.granted ? [accessResolution.note] : []
  }

  // Peça visual montada na pasta da tarefa (logo original aplicado pelo Hermes): a arte final vai ao WhatsApp no lugar da gerada.
  // A pasta da tarefa não está entre as que o WhatsApp envia; a cópia vai para a pasta das imagens geradas.
  withDeliverables(node: TaskExecutionNodeType): TaskExecutionNodeType {
    return async (state) => {
      const update = await node(state)
      const developerReport = update.developerReport
      const finalArt = extractFinalArt(developerReport)
      if (!developerReport || !finalArt.length || !this.taskContext) return update
      const exported = await this.taskContext
        .exportDeliverables({ workspacePath: state.workspacePath, paths: finalArt, executionTaskId: state.taskId })
        .catch((error: unknown) => {
          this.logger.warn({ event: LogEventEnum.TASK_ACCESS_FAILED, message: 'final art export failed', error })
          return []
        })
      if (!exported.length) return update
      return { ...update, developerReport: { ...developerReport, attachments: buildFinalArtAttachments(exported, developerReport) } }
    }
  }

  // O gasto do Hermes entra no total da etapa que pediu.
  withMachine(node: TaskExecutionNodeType): TaskExecutionNodeType {
    return async (state) => {
      const update = await node(state)
      if (!this.teamMachine || !state.trelloCardId) return update
      const totalCostUsd = (update.totalCostUsd ?? 0) + this.teamMachine.takeCost(state.taskId)
      return { ...update, totalCostUsd }
    }
  }

  // O Supervisor já leu os arquivos do plano. O hash deles vai junto com o plano para o Developer saber o que mudou.
  withReadingSnapshot(node: TaskExecutionNodeType): TaskExecutionNodeType {
    return async (state) => {
      const update = await node(state)
      const readingPaths = update.executionPlan?.readings?.map((reading) => reading.path) ?? []
      if (!readingPaths.length || !this.workspaceSnapshot || !state.workspacePath) return update
      return { ...update, readingSnapshot: await this.workspaceSnapshot.fingerprint(state.workspacePath, readingPaths) }
    }
  }

  withCheckedReadings(node: TaskExecutionNodeType): TaskExecutionNodeType {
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

}
