import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { buildPrompt, buildPromptSection, buildTodaySection } from '../prompt-section.builder.js'
import { SpecialistInputType } from '../specialist-input.type.js'
import { MastersAdvisorDefinition } from './masters-advisor.definition.js'

@Injectable()
export class MastersAdvisorAgent extends BaseAgent<SpecialistInputType> {
  protected readonly definition = MastersAdvisorDefinition

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  protected buildPrompt(specialistInput: SpecialistInputType): string {
    return buildPrompt([buildTodaySection(), buildPromptSection('Pergunta', specialistInput.question)])
  }
}
