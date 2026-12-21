import { AgentOutputType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { ConversationalDefinition } from './conversational.definition.js'

export type ConversationTurnType = {
  fromRequester: boolean
  text: string
}

export type ConversationalInputType = {
  message: string
  history: ConversationTurnType[]
  pendingPlan?: string
  projects?: string[]
}

export type ConversationDecisionType = AgentOutputType<typeof ConversationalDefinition>
