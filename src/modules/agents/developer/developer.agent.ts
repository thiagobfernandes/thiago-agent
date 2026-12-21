import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { buildExecutionPlanSection, buildPrompt, buildPromptList, buildPromptSection } from '../prompt-section.builder.js'
import { ExecutionTrackEnum } from '../supervisor/execution-track.enum.js'
import { DeveloperDefinition, ResearchDefinition, TextDeliveryDefinition } from './developer.definition.js'
import { DeveloperInputType, DeveloperReportType } from './developer.types.js'

@Injectable()
export class DeveloperAgent extends BaseAgent<DeveloperInputType, DeveloperReportType> {
  protected readonly definition = DeveloperDefinition

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  protected override definitionFor(input: DeveloperInputType) {
    if (input.executionPlan.track === ExecutionTrackEnum.RESEARCH) return ResearchDefinition
    if (input.executionPlan.track === ExecutionTrackEnum.TEXT_DELIVERY) return TextDeliveryDefinition
    return this.definition
  }

  protected buildPrompt(developerInput: DeveloperInputType): string {
    return buildPrompt([
      buildPromptSection('Solicitação', developerInput.request),
      buildExecutionPlanSection(developerInput.executionPlan),
      buildPromptSection(
        'Pendências da revisão anterior',
        buildPromptList(developerInput.reviewIssues.map((reviewIssue) => `${reviewIssue.file}: ${reviewIssue.detail}`)),
      ),
    ])
  }
}
