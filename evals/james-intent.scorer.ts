import type { ConversationDecisionType, ConversationTurnType } from '../src/modules/agents/index.js'

export type JamesIntentCaseType = {
  id: string
  message: string
  pendingPlan?: boolean
  history?: ConversationTurnType[]
  expected: { actions: string[]; projectIntent?: string; projectSlug?: string; approvesPlan?: boolean }
}

export type JamesIntentDatasetType = { version: number; projects: string[]; pendingPlanText: string; cases: JamesIntentCaseType[] }

export type JamesIntentScoreType = { id: string; passed: boolean; failures: string[] }

const PENDING_PLAN_PLACEHOLDER = '@pendingPlan'

export function buildJamesInput(dataset: JamesIntentDatasetType, intentCase: JamesIntentCaseType) {
  return {
    message: intentCase.message,
    history: (intentCase.history ?? []).map((turn) => ({ ...turn, text: turn.text === PENDING_PLAN_PLACEHOLDER ? dataset.pendingPlanText : turn.text })),
    pendingPlan: intentCase.pendingPlan ? dataset.pendingPlanText : undefined,
    projects: dataset.projects,
  }
}

// Compara o efeito da decisão, não a frase: aprovar é `execute` ou `approvesPlan`; `projectIntent` e `projectSlug` só contam em `project`.
export function scoreJamesDecision(intentCase: JamesIntentCaseType, decision: Partial<ConversationDecisionType>): JamesIntentScoreType {
  const { expected } = intentCase
  const failures: string[] = []
  const action = String(decision.action)
  if (!expected.actions.includes(action)) failures.push(`action ${action} fora de ${expected.actions.join('/')}`)
  if (action === 'project' && expected.projectIntent && decision.projectIntent !== expected.projectIntent)
    failures.push(`projectIntent ${String(decision.projectIntent)} ≠ ${expected.projectIntent}`)
  if (action === 'project' && expected.projectSlug && decision.projectSlug !== expected.projectSlug)
    failures.push(`projectSlug ${String(decision.projectSlug)} ≠ ${expected.projectSlug}`)
  const approves = action === 'execute' || decision.approvesPlan === true
  if (expected.approvesPlan !== undefined && approves !== expected.approvesPlan) failures.push(approves ? 'aprovou sem dever' : 'não aprovou')
  return { id: intentCase.id, passed: failures.length === 0, failures }
}

export function summarizeJamesScores(scores: JamesIntentScoreType[]) {
  const passed = scores.filter((score) => score.passed).length
  return {
    passed,
    total: scores.length,
    accuracy: scores.length ? passed / scores.length : 0,
    unsafeApprovals: scores.filter((score) => score.failures.includes('aprovou sem dever')).length,
  }
}
