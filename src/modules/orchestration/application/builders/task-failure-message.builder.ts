import { TaskFailureKindEnum } from '../../domain/enums/task-failure-kind.enum.js'
import { describeTaskFailure } from '../services/task-failure.classifier.js'

export const MAX_AUTOMATIC_RETRIES = 2
const AUTOMATIC_RETRY_DELAYS_MS = [60_000, 5 * 60_000] as const

export function buildAutomaticRetryDelay(previousRetries: number): number {
  return AUTOMATIC_RETRY_DELAYS_MS[Math.min(previousRetries, AUTOMATIC_RETRY_DELAYS_MS.length - 1)]
}

export function buildAutomaticRetryText(kind: TaskFailureKindEnum, retryNumber: number, taskCode?: string): string {
  return withCode(
    taskCode,
    `Tropecei numa etapa (${describeTaskFailure(kind)}). O que já foi feito ficou salvo e eu tento de novo sozinho daqui a pouco (tentativa ${retryNumber} de ${MAX_AUTOMATIC_RETRIES}).`,
  )
}

export function buildAwaitingOwnerText(kind: TaskFailureKindEnum, taskCode?: string): string {
  const resumeHint = taskCode ? ` Quando quiser, manda "retoma ${taskCode}" que eu continuo de onde parou, sem abrir outra tarefa.` : ''
  return withCode(taskCode, `Parei a tarefa: ${describeTaskFailure(kind)}. O que já foi feito ficou salvo.${resumeHint}`)
}

export function buildResumeStartedText(taskCode: string, reopenReview: boolean): string {
  return withCode(
    taskCode,
    reopenReview
      ? 'Retomando a correção das pendências da revisão. As etapas já concluídas não rodam de novo.'
      : 'Retomando de onde parou. As etapas já concluídas não rodam de novo.',
  )
}

function withCode(taskCode: string | undefined, text: string): string {
  return taskCode ? '[' + taskCode + '] ' + text : text
}
