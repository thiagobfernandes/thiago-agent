import { ExecutionPolicy, Operation, policies } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { shortenText } from '../../../../shared/application/text.shortener.js'
import { ExecutionTrackEnum } from '../../../agents/index.js'
import { TaskExecutionNodeEnum } from '../../domain/enums/task-execution-node.enum.js'
import type { TaskExecutionStateType } from './task-execution.state.js'
import { buildStateVerificationNote, extractOpenReviewIssues } from './task-state.js'

// Entrega confidencial não passa por modelo: o resumo é o do próprio agente, encurtado. O texto inteiro sai em "detalhes CÓDIGO".
const LOCAL_SUMMARY_LIMIT = 500
const RESTRICTED_MANAGEMENT_QUESTION =
  'Cartão confirmado. O escopo gerencial restrito exige tratamento local. Nenhuma alteração externa adicional foi executada.'
const RESTRICTED_PROSPECTING_QUESTION = 'A prospecção requer dados públicos. Remova informações restritas do escopo.'

type StepUpdateType = Partial<TaskExecutionStateType>

// Etapas que a política resolve sem chamar modelo. A resposta volta pronta e o diário grava como qualquer etapa.
// undefined = a etapa roda normalmente.
export function findStepShortcut(node: TaskExecutionNodeEnum, state: TaskExecutionStateType, policy: ExecutionPolicy): StepUpdateType | undefined {
  if (policy.operation === Operation.Management && policy.cardOnly) return buildCardOnlyStep(node, state)
  if (node === TaskExecutionNodeEnum.SUPERVISOR && policy.confidential && !policies[policy.operation].technical) return buildRestrictedPlan(policy)
  if (node === TaskExecutionNodeEnum.FINALIZER && policy.confidential) return buildLocalFinalMessage(state)
  return undefined
}

// Demanda só de gestão: o cartão já foi confirmado, não há trabalho técnico.
function buildCardOnlyStep(node: TaskExecutionNodeEnum, state: TaskExecutionStateType): StepUpdateType {
  const summary = 'Cartão confirmado no Trello · ' + state.trelloCardId
  if (node === TaskExecutionNodeEnum.SUPERVISOR)
    return {
      executionPlan: { track: ExecutionTrackEnum.TEXT_DELIVERY, summary, steps: [], affectedPaths: [], acceptanceCriteria: [], blockingQuestions: [] },
      totalCostUsd: 0,
    }
  if (node === TaskExecutionNodeEnum.DEVELOPER) return { developerReport: { summary, changedFiles: [] }, totalCostUsd: 0 }
  return { finalMessage: summary, totalCostUsd: 0 }
}

// Escopo confidencial sem trabalho técnico: nada vai ao modelo, a tarefa para com a explicação.
function buildRestrictedPlan(policy: ExecutionPolicy): StepUpdateType {
  const question = policy.operation === Operation.Management ? RESTRICTED_MANAGEMENT_QUESTION : RESTRICTED_PROSPECTING_QUESTION
  return {
    executionPlan: {
      track: ExecutionTrackEnum.RESEARCH,
      summary: 'Escopo restrito',
      steps: [],
      affectedPaths: [],
      acceptanceCriteria: [],
      blockingQuestions: [question],
    },
    finalMessage: question,
    totalCostUsd: 0,
  }
}

function buildLocalFinalMessage(state: TaskExecutionStateType): StepUpdateType {
  return {
    finalMessage: [
      shortenText(state.developerReport?.summary ?? '', LOCAL_SUMMARY_LIMIT),
      ...extractOpenReviewIssues(state).map((issue) => issue.detail),
      shortenText(state.documentationReport?.summary ?? '', LOCAL_SUMMARY_LIMIT),
      buildStateVerificationNote(state),
    ]
      .filter(Boolean)
      .join('\n'),
    totalCostUsd: 0,
  }
}
