import type { AgentOutputType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import type { ConversationTurnType } from '../conversational/conversational.types.js'
import type { ConversationSummarizerDefinition } from './conversation-summarizer.definition.js'

export type ConversationSummarizerInputType = { turns: ConversationTurnType[]; projectName?: string }
export type ConversationSummarizerOutputType = AgentOutputType<typeof ConversationSummarizerDefinition>
