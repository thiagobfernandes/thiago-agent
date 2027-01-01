import type { AgentRunContextType } from '../../../../shared/agent-kit/domain/agent-execution.type.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import type { ReviewIssueType } from '../../../agents/index.js'
import { assessDeveloperVerification, buildVerificationNote } from './developer-verification.js'
import type { TaskExecutionStateType } from './task-execution.state.js'

// O que o Developer mudou antes de parar também é entrega dele: sem isso, a revisão e a checagem de escopo não veriam esses arquivos.
export function mergeDeveloperWork(before: Partial<TaskExecutionStateType>, after: Partial<TaskExecutionStateType>): Partial<TaskExecutionStateType> {
  if (!before.developerReport || !after.developerReport) return {}
  const changedFiles = [...new Set([...before.developerReport.changedFiles, ...after.developerReport.changedFiles])]
  // A rodada seguinte pode só conferir ou reaproveitar: sem anexo novo, vale o da anterior.
  const attachments = after.developerReport.attachments?.length ? after.developerReport.attachments : before.developerReport.attachments
  return {
    developerReport: { ...after.developerReport, changedFiles, ...(attachments?.length ? { attachments } : {}) },
    technicalHandoffs: [...(before.technicalHandoffs ?? []), ...(after.technicalHandoffs ?? [])],
  }
}

export function buildStateVerificationNote(state: TaskExecutionStateType): string | undefined {
  return buildVerificationNote(assessDeveloperVerification(state.developerReport, state.executionPlan))
}

export function extractOpenReviewIssues(state: TaskExecutionStateType): ReviewIssueType[] {
  if (isReviewApproved(state)) return []
  return state.reviewVerdict?.issues ?? []
}

export function isReviewApproved(state: TaskExecutionStateType): boolean {
  return state.reviewVerdict?.approved ?? false
}

// No caminho de task esses campos já foram preenchidos pelos nós anteriores; a ausência indica grafo mal montado.
export function requireStateField<Value>(value: Value | undefined, field: string): Value {
  if (value === undefined) {
    throw new DomainException('task-execution-workflow', 'invalid state', `${field} is missing`, ExceptionStatusEnum.INTERNAL)
  }
  return value
}

export function buildAgentContext(state: TaskExecutionStateType): AgentRunContextType {
  return { taskId: state.taskId, workspacePath: state.workspacePath }
}

// Sem hash no plano ou agora (arquivo novo, apagado, protegido): não dá para afirmar que está igual.
export function isReadingChanged(snapshot: Record<string, string> | undefined, current: Record<string, string>, readingPath: string): boolean | undefined {
  const before = snapshot?.[readingPath]
  if (!before) return undefined
  return before !== current[readingPath]
}
