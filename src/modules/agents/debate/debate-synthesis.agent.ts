import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { buildPrompt, buildPromptList, buildPromptSection } from '../prompt-section.builder.js'
import { buildDebateBriefSections } from './debate-prompt.builder.js'
import { DebateSynthesisDefinition, type DebateSynthesisOutputType } from './debate-synthesis.definition.js'
import type { DebateOpinionRecordType, DebateSynthesisInputType } from './debate.types.js'

@Injectable()
export class DebateSynthesisAgent extends BaseAgent<DebateSynthesisInputType, DebateSynthesisOutputType> {
  protected readonly definition = DebateSynthesisDefinition

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  protected buildPrompt(debateSynthesisInput: DebateSynthesisInputType): string {
    return buildPrompt([
      buildDebateBriefSections(debateSynthesisInput.brief),
      ...debateSynthesisInput.opinions.map(buildOpinionSection),
      buildPromptSection('Perspectivas sem posição (análise parcial)', buildPromptList(debateSynthesisInput.missingPerspectives)),
    ])
  }
}

function buildOpinionSection(debateOpinionRecord: DebateOpinionRecordType): string {
  const { position, arguments: opinionArguments, risks, conditions, confidence } = debateOpinionRecord.opinion
  return buildPromptSection(
    `Posição (${debateOpinionRecord.perspective}, confiança ${confidence})`,
    [position, 'Argumentos:', buildPromptList(opinionArguments), 'Riscos:', buildPromptList(risks), 'Muda se:', buildPromptList(conditions)].join('\n'),
  )
}
