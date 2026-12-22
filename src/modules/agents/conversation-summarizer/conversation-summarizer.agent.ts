import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { buildPrompt, buildPromptSection } from '../prompt-section.builder.js'
import { ConversationSummarizerDefinition } from './conversation-summarizer.definition.js'
import type { ConversationSummarizerInputType, ConversationSummarizerOutputType } from './conversation-summarizer.types.js'

@Injectable()
export class ConversationSummarizerAgent extends BaseAgent<ConversationSummarizerInputType, ConversationSummarizerOutputType> {
  protected readonly definition = ConversationSummarizerDefinition

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  protected buildPrompt(conversationSummarizerInput: ConversationSummarizerInputType): string {
    return buildPrompt([
      ...(conversationSummarizerInput.projectName ? [buildPromptSection('Projeto do trecho', conversationSummarizerInput.projectName)] : []),
      buildPromptSection(
        'Trecho da conversa',
        conversationSummarizerInput.turns
          .map((conversationTurn) => `${conversationTurn.fromRequester ? 'Solicitante' : 'Assistente'}: ${conversationTurn.text}`)
          .join('\n'),
      ),
    ])
  }
}
