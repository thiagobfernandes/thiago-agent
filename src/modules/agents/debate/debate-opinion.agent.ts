import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import type { AgentDefinitionType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { buildDebateBriefSections } from './debate-prompt.builder.js'
import { buildDebateOpinionDefinition, type DebateOpinionOutputType } from './debate-opinion.definition.js'
import { DebatePerspectiveEnum } from './debate-perspective.enum.js'
import type { DebateOpinionInputType } from './debate.types.js'

@Injectable()
export class DebateOpinionAgent extends BaseAgent<DebateOpinionInputType, DebateOpinionOutputType> {
  protected readonly definition = buildDebateOpinionDefinition(DebatePerspectiveEnum.ARCHITECTURE)

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  protected override definitionFor(debateOpinionInput: DebateOpinionInputType): AgentDefinitionType<DebateOpinionOutputType> {
    return buildDebateOpinionDefinition(debateOpinionInput.perspective)
  }

  protected buildPrompt(debateOpinionInput: DebateOpinionInputType): string {
    return buildDebateBriefSections(debateOpinionInput.brief)
  }
}
