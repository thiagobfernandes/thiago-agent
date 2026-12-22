import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { buildExecutionPlanSection, buildPrompt, buildPromptList, buildPromptSection } from '../prompt-section.builder.js'
import { ReviewerDefinition } from './reviewer.definition.js'
import type { DeveloperVerificationType, ReviewResponseType } from '../developer/developer.types.js'
import { ReviewerInputType, ReviewVerdictType } from './reviewer.types.js'

function buildClarificationSections(reviewerInput: ReviewerInputType): string[] {
  const clarificationAnswer = reviewerInput.clarificationAnswer
  if (!clarificationAnswer) return []
  return [
    buildPromptSection(
      'Esclarecimento do Developer',
      [
        `Pergunta: ${clarificationAnswer.question}`,
        `Resultado: ${clarificationAnswer.outcome}`,
        clarificationAnswer.answer,
        buildPromptList(clarificationAnswer.evidence),
      ].join('\n'),
    ),
  ]
}

function buildVerificationText(developerVerification: DeveloperVerificationType | undefined): string {
  if (!developerVerification) return 'O Developer não declarou verificação.'
  return buildPromptList([
    ...developerVerification.commands.map(
      (command) => `${command.command}: ${command.result}${command.exitCode === undefined ? '' : ` (código ${command.exitCode})`}`,
    ),
    ...developerVerification.criteria.map((criterion) => `critério "${criterion.criterion}": ${criterion.status}`),
    ...developerVerification.gaps.map((gap) => `lacuna: ${gap}`),
  ])
}

function buildReviewResponseText(reviewResponse: ReviewResponseType): string {
  const alternative = reviewResponse.alternative ? ` Alternativa: ${reviewResponse.alternative}` : ''
  return `${reviewResponse.file} (${reviewResponse.decision}): ${reviewResponse.issue}. Evidência: ${reviewResponse.evidence}.${alternative}`
}

@Injectable()
export class ReviewerAgent extends BaseAgent<ReviewerInputType, ReviewVerdictType> {
  protected readonly definition = ReviewerDefinition

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  protected buildPrompt(reviewerInput: ReviewerInputType): string {
    return buildPrompt([
      buildPromptSection('Solicitação', reviewerInput.request),
      buildExecutionPlanSection(reviewerInput.executionPlan),
      buildPromptSection('Resumo do Developer', reviewerInput.developerSummary),
      buildPromptSection('Arquivos alterados', buildPromptList(reviewerInput.changedFiles)),
      buildPromptSection('Verificação declarada pelo Developer', buildVerificationText(reviewerInput.developerVerification)),
      ...buildClarificationSections(reviewerInput),
      buildPromptSection('Resposta do Developer à revisão anterior', buildPromptList((reviewerInput.reviewResponses ?? []).map(buildReviewResponseText))),
    ])
  }
}
