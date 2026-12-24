import { AgentUsageLimitError } from '../../../../shared/agent-kit/domain/agent-usage-limit.error.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { isInvalidStructuredOutput } from '../../../../shared/agent-kit/domain/agent-output.error.js'
import { TaskFailureKindEnum } from '../../domain/enums/task-failure-kind.enum.js'
import { TransientStepError, UncertainStepError } from '../workflows/workflow-journal.js'

// Etapa interrompida (app caiu no meio) pode ter deixado efeito externo: só o dono libera a retomada.
// Erros que outra tentativa não resolve: escopo, política, conta ou configuração do projeto.
const CONFIGURATION_FAILURE = /escopo|autoriza|pol[ií]tica|Conta solicitada|Projeto fora|Escrita exige|diret[oó]rio|AGENT_WORK_CODEX_HOME|Configure/i

export const AUTO_RETRYABLE_FAILURES: ReadonlySet<TaskFailureKindEnum> = new Set([
  TaskFailureKindEnum.INVALID_OUTPUT,
  TaskFailureKindEnum.INTEGRATION,
  TaskFailureKindEnum.AGENT_ERROR,
])

export function classifyTaskFailure(error: unknown): TaskFailureKindEnum {
  if (error instanceof AgentUsageLimitError) return TaskFailureKindEnum.USAGE_LIMIT
  if (error instanceof UncertainStepError) return TaskFailureKindEnum.INTERRUPTED
  if (error instanceof TransientStepError) return TaskFailureKindEnum.INTEGRATION
  if (error instanceof DomainException && error.description === 'error_max_budget_usd') return TaskFailureKindEnum.BUDGET_EXCEEDED
  if (error instanceof DomainException && error.description === 'error_max_turns') return TaskFailureKindEnum.TURN_LIMIT
  if (isInvalidStructuredOutput(error)) return TaskFailureKindEnum.INVALID_OUTPUT
  if (error instanceof Error && CONFIGURATION_FAILURE.test(error.message)) return TaskFailureKindEnum.CONFIGURATION
  return TaskFailureKindEnum.AGENT_ERROR
}

const FAILURE_DESCRIPTIONS: Record<TaskFailureKindEnum, string> = {
  [TaskFailureKindEnum.USAGE_LIMIT]: 'limite de uso do modelo',
  [TaskFailureKindEnum.INVALID_OUTPUT]: 'o agente devolveu uma resposta fora do formato',
  [TaskFailureKindEnum.INTERRUPTED]: 'a etapa foi interrompida no meio (o app caiu ou reiniciou)',
  [TaskFailureKindEnum.INTEGRATION]: 'uma integração ficou indisponível',
  [TaskFailureKindEnum.CONFIGURATION]: 'escopo ou configuração do projeto',
  [TaskFailureKindEnum.TURN_LIMIT]: 'o agente usou todos os passos permitidos sem terminar',
  [TaskFailureKindEnum.BUDGET_EXCEEDED]: 'a etapa passou do teto de custo por execução (AGENT_MAX_BUDGET_USD)',
  [TaskFailureKindEnum.REVIEW_EXHAUSTED]: 'as rodadas de revisão acabaram com pendências',
  [TaskFailureKindEnum.AGENT_ERROR]: 'o agente falhou durante a execução',
}

export function describeTaskFailure(kind: TaskFailureKindEnum): string {
  return FAILURE_DESCRIPTIONS[kind]
}
