import type { WorkflowStepType } from '../../../../shared/agent-kit/application/workflow/base.workflow.js'
import type { ExecutionPlanType } from '../../../agents/index.js'
import { MAX_REVIEW_ROUNDS, TaskExecutionNodeEnum } from './task-execution.workflow.js'
import type { TaskExecutionStateType } from './task-execution.state.js'

const MAX_LISTED_STEPS = 6

type TaskProgressBuilderType = (stateUpdate: Partial<TaskExecutionStateType>) => string | undefined

// Documentation e Finalizer não avisam: logo depois deles chega a mensagem final.
const PROGRESS_BUILDER_BY_NODE: Partial<Record<string, TaskProgressBuilderType>> = {
  [TaskExecutionNodeEnum.SUPERVISOR]: buildPlanningProgressText,
  [TaskExecutionNodeEnum.DEVELOPER]: buildDevelopmentProgressText,
  [TaskExecutionNodeEnum.REVIEWER]: buildReviewProgressText,
}

export function buildTaskProgressText(workflowStep: WorkflowStepType<TaskExecutionStateType>): string | undefined {
  const sections = [buildAdvisorText(workflowStep.stateUpdate), PROGRESS_BUILDER_BY_NODE[workflowStep.nodeName]?.(workflowStep.stateUpdate)]
  return sections.filter(Boolean).join('\n\n') || undefined
}

// O dono sempre vê o que foi respondido no lugar dele, para poder discordar.
function buildAdvisorText({ advisorAnswers }: Partial<TaskExecutionStateType>): string | undefined {
  if (!advisorAnswers?.length) return undefined
  const answerLines = advisorAnswers.map(({ question, answer }) => `*Dúvida:* ${question}\n*Resposta:* ${answer}`)
  return ['👁️ *O Argos respondeu uma dúvida técnica por você*', ...answerLines, 'Se discordar, me manda a correção com o código da tarefa.'].join('\n\n')
}

function buildPlanningProgressText(stateUpdate: Partial<TaskExecutionStateType>): string | undefined {
  const executionPlan = stateUpdate.executionPlan
  if (!executionPlan || executionPlan.blockingQuestions.length > 0 || isTechnicalAnswer(stateUpdate)) return undefined
  return ['📋 *Plano montado*', executionPlan.summary.trim(), buildStepsText(executionPlan.steps)].filter((section) => section.length > 0).join('\n\n')
}

// A resposta do Supervisor a uma dúvida do Developer é conversa interna da equipe, não um plano novo para o dono.
function isTechnicalAnswer(stateUpdate: Partial<TaskExecutionStateType>): boolean {
  return (stateUpdate.questionRounds ?? 0) > 0
}

function buildStepsText(steps: ExecutionPlanType['steps']): string {
  if (steps.length === 0) return ''
  const stepLines = steps.slice(0, MAX_LISTED_STEPS).map((step, stepIndex) => `${stepIndex + 1}. ${step.title}`)
  const hiddenStepsCount = steps.length - stepLines.length
  const hiddenStepsLines = hiddenStepsCount > 0 ? [`_e mais ${pluralize(hiddenStepsCount, 'passo', 'passos')}_`] : []
  return ['*O que vou fazer:*', ...stepLines, ...hiddenStepsLines].join('\n')
}

function buildDevelopmentProgressText(stateUpdate: Partial<TaskExecutionStateType>): string | undefined {
  if (stateUpdate.developerReport?.technicalQuestion) return undefined
  const changedFilesCount = stateUpdate.developerReport?.changedFiles.length ?? 0
  if (changedFilesCount === 0) return undefined
  return `Alterações feitas em ${pluralize(changedFilesCount, 'arquivo', 'arquivos')}. Agora vou revisar tudo.`
}

function buildReviewProgressText(stateUpdate: Partial<TaskExecutionStateType>): string | undefined {
  const reviewVerdict = stateUpdate.reviewVerdict
  if (!reviewVerdict) return undefined
  if (reviewVerdict.approved) return 'Revisão ok! Vou só atualizar a documentação e já te conto o resultado.'
  const issuesText = pluralize(reviewVerdict.issues.length, 'ponto', 'pontos')
  if ((stateUpdate.reviewRounds ?? 0) >= MAX_REVIEW_ROUNDS) return `Ainda ficaram ${issuesText} da revisão em aberto. Vou fechar e te conto o que falta.`
  return `Na revisão encontrei ${issuesText} para ajustar. Já estou corrigindo.`
}

function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`
}
