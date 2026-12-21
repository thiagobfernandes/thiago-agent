import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { buildExecutionPlanSection, buildPrompt, buildPromptSection, buildTodaySection } from '../prompt-section.builder.js'
import { LearningPathArchitectDefinition } from './learning-path-architect.definition.js'
import { LearningPathArchitectInputType, LearningRoadmapReportType } from './learning-path-architect.types.js'

@Injectable()
export class LearningPathArchitectAgent extends BaseAgent<LearningPathArchitectInputType, LearningRoadmapReportType> {
  protected readonly definition = LearningPathArchitectDefinition

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  protected buildPrompt(learningPathArchitectInput: LearningPathArchitectInputType): string {
    return buildPrompt([
      buildTodaySection(),
      buildPromptSection('Solicitação', learningPathArchitectInput.request),
      buildExecutionPlanSection(learningPathArchitectInput.executionPlan),
    ])
  }
}
