import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import type { AgentDefinitionType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { buildPrompt, buildPromptSection } from '../prompt-section.builder.js'
import { ArgosDefinition } from './argos.definition.js'
import type { ArgosInputType, ArgosOutputType } from './argos.types.js'

@Injectable()
export class ArgosAgent extends BaseAgent<ArgosInputType, ArgosOutputType> {
  protected readonly definition = ArgosDefinition

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  protected definitionFor({ provider, model }: ArgosInputType): AgentDefinitionType<ArgosOutputType> {
    return { ...this.definition, provider, ...(model ? { model } : {}) }
  }

  protected buildPrompt({ goal, answer, evidence, previousFollowUps }: ArgosInputType): string {
    return buildPrompt([
      buildPromptSection('O que foi pedido', goal),
      buildPromptSection('Resposta ou entrega a conferir', answer),
      buildPromptSection('Evidência oficial', evidence || '(nenhuma disponível)'),
      ...(previousFollowUps.length ? [buildPromptSection('O que você já pediu nas rodadas anteriores', previousFollowUps.join('\n'))] : []),
    ])
  }
}
