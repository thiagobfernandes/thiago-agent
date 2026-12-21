import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { buildPromptSection } from '../prompt-section.builder.js'
import { SupervisorDefinition } from './supervisor.definition.js'
import { ExecutionPlanType, SupervisorInputType } from './supervisor.types.js'

@Injectable()
export class SupervisorAgent extends BaseAgent<SupervisorInputType, ExecutionPlanType> {
  protected readonly definition = SupervisorDefinition

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  protected buildPrompt(supervisorInput: SupervisorInputType): string {
    return buildPromptSection('Solicitação', supervisorInput.request)
  }
}
