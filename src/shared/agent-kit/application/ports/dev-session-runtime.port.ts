import type { AgentAccountEnum } from '../../domain/agent-account.enum.js'
import type { DevTurnOutcomeEnum } from '../../domain/dev-turn-outcome.enum.js'

export type DevQuestionType = {
  question: string
  options: { label: string; description?: string }[]
  multiSelect: boolean
}

export type DevPermissionRequestType = { toolName: string; summary: string; reason?: string }
export type DevPermissionAnswerType = { allowed: boolean; message?: string }

export type DevTurnInputType = {
  prompt: string
  workspacePath: string
  account: AgentAccountEnum
  // Conversa a retomar. Sem ela o turno começa uma nova.
  sessionId?: string
  abortController: AbortController
  onSession: (sessionId: string) => Promise<void>
  onProgress: (text: string) => Promise<void>
  onTool: (toolName: string) => void
  askQuestion: (devQuestion: DevQuestionType) => Promise<string>
  askPermission: (devPermissionRequest: DevPermissionRequestType) => Promise<DevPermissionAnswerType>
}

export type DevTurnResultType = { outcome: DevTurnOutcomeEnum; text?: string; resetsAt?: Date }

export abstract class DevSessionRuntimePort {
  // Motivo pelo qual a conta não pode ser usada nesta máquina; undefined quando está pronta.
  abstract findAccountProblem(account: AgentAccountEnum): string | undefined
  abstract runTurn(devTurnInput: DevTurnInputType): Promise<DevTurnResultType>
}
