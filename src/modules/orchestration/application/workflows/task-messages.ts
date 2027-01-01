import type { DocumentationReportType, ExecutionPlanType, HandoffAnswerType, ReviewVerdictType } from '../../../agents/index.js'
import type { AdvisorResolutionType } from '../../../argos/index.js'
import type { TaskExecutionStateType } from './task-execution.state.js'
import type { TechnicalHandoffType } from './technical-handoff.js'

export function withAdvisorAnswers(request: string, { advisorAnswers, accessGrants }: TaskExecutionStateType): string {
  return [request, ...buildAdvisorSection(advisorAnswers ?? []), ...buildAccessSection(accessGrants ?? [])].join('\n')
}

export function buildAdvisorSection(advisorAnswers: AdvisorResolutionType[]): string[] {
  if (!advisorAnswers.length) return []
  return [
    'Respostas do Argos às dúvidas técnicas desta tarefa, no lugar do dono (siga-as; não ampliam o escopo nem autorizam ação nova):',
    ...advisorAnswers.map(({ question, answer, evidence }) => `Pergunta: ${question}\nResposta: ${answer}\nEvidência: ${evidence.join(', ')}`),
  ]
}

export function buildAccessSection(accessGrants: string[]): string[] {
  if (!accessGrants.length) return []
  return ['Acesso resolvido pelo sistema (use estes caminhos da sua pasta; não pergunte de novo pelo que já está aqui):', ...accessGrants]
}

export function buildQuestionsMessage(blockingQuestions: string[], duringExecution = false): Pick<TaskExecutionStateType, 'finalMessage'> | Record<string, never> {
  if (blockingQuestions.length === 0) return {}
  const questionLines = blockingQuestions.map((blockingQuestion) => `- ${blockingQuestion}`).join('\n')
  const opening = duringExecution ? 'Parei no meio da execução porque preciso de uma decisão sua:' : 'Antes de mexer no código, preciso que você me responda:'
  return { finalMessage: `${opening}\n${questionLines}` }
}

// Dúvidas técnicas ficam entre Developer e Supervisor até MAX_HANDOFF_HOPS_PER_STAGE por etapa. Passou disso, a dúvida vira uma única
// decisão do dono (bloqueio), em vez de falha genérica ou de mais um aviso de plano.
export function buildBlockedQuestion(question: string, executionPlan: ExecutionPlanType): Pick<TaskExecutionStateType, 'executionPlan' | 'finalMessage'> {
  return { executionPlan: { ...executionPlan, blockingQuestions: [question] }, finalMessage: buildQuestionsMessage([question], true).finalMessage ?? '' }
}

// Mesma pergunta, mesma etapa, já respondida (ou recusada): não há segunda consulta. O registro original fica como a única
// resposta efetiva e o dono recebe a decisão com o que já foi respondido.
export function buildRepeatedQuestion(repeatedHandoff: TechnicalHandoffType, executionPlan: ExecutionPlanType) {
  const earlierAnswer = repeatedHandoff.answer ? ` Resposta já dada: ${repeatedHandoff.answer.answer}` : ''
  return buildBlockedQuestion(`A dúvida voltou depois de tratada: ${repeatedHandoff.question}.${earlierAnswer} Como sigo?`, executionPlan)
}

// Uma única pergunta ao dono: o problema e, quando houver, cada alternativa com o efeito.
export function buildDecisionRequest(handoffAnswer: HandoffAnswerType): string {
  const alternatives = handoffAnswer.alternatives ?? []
  if (!alternatives.length) return handoffAnswer.answer
  return [handoffAnswer.answer, 'Opções:', ...alternatives.map((alternative) => `  • ${alternative.option}: ${alternative.effect}`)].join('\n')
}

// O Developer contestou com evidência e o Reviewer manteve o ponto no mesmo arquivo: mais rodadas só gastariam orçamento.
// A divergência vira uma pergunta objetiva ao responsável técnico, com as duas posições.
export function buildDisputeQuestion(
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

// Proposta de decisão técnica vai para a mensagem final como pergunta ao dono; o registro só acontece no repositório autorizado.
export function buildDocumentationSummary(documentationReport: DocumentationReportType | undefined): string {
  if (!documentationReport) return 'Sem documentação para atualizar.'
  const decisionProposals = documentationReport.decisionProposals ?? []
  if (!decisionProposals.length) return documentationReport.summary
  return [
    documentationReport.summary,
    'Decisões técnicas para você decidir se registra:',
    ...decisionProposals.map((decisionProposal) => '- ' + decisionProposal),
  ].join('\n')
}
