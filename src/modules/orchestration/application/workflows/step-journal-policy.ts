import { ExecutionPolicy, policies } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { TaskExecutionNodeEnum } from '../../domain/enums/task-execution-node.enum.js'
import type { TaskExecutionStateType } from './task-execution.state.js'

type StepWritePolicyType = (policy: ExecutionPolicy) => boolean

const WRITING_ACCESS = new Set(['write', 'docs', 'test'])

// Se a etapa pode ter gravado algo quando é interrompida. Etapa que grava não é repetida às cegas na retomada
// (UncertainStepError): o dono confere antes. Nó fora da tabela não grava.
const STEP_WRITES: Partial<Record<TaskExecutionNodeEnum, StepWritePolicyType>> = {
  [TaskExecutionNodeEnum.DEVELOPER]: (policy) => WRITING_ACCESS.has(policies[policy.operation].access) || !!policy.fetch,
  [TaskExecutionNodeEnum.DOCUMENTATION]: () => true,
}

export function mayStepWrite(node: TaskExecutionNodeEnum, policy: ExecutionPolicy): boolean {
  return STEP_WRITES[node]?.(policy) ?? false
}

// Chave da etapa no diário (workflow_steps). Mudar o formato quebra a retomada das tarefas em andamento.
export function buildStepJournalKey(node: TaskExecutionNodeEnum, state: TaskExecutionStateType): string {
  return [node, state.reviewRounds, state.questionRounds, Boolean(state.developerReport?.technicalQuestion)].join(':')
}
