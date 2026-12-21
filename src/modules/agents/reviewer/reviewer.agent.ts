import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { buildExecutionPlanSection, buildPrompt, buildPromptList, buildPromptSection } from '../prompt-section.builder.js'
import { ReviewerDefinition } from './reviewer.definition.js'
import { ReviewerInputType, ReviewVerdictType } from './reviewer.types.js'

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
    ])
  }
}
