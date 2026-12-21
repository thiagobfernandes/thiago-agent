import { findAgentIdentity } from '../../domain/constants/agent-identity.constant.js'
import { AgentMessageEntity } from '../../domain/entities/agent-message.entity.js'

export function buildAgentMessageText(agentMessageEntity: AgentMessageEntity): string {
  const agentIdentity = findAgentIdentity(agentMessageEntity.senderAgentId)
  const taskPrefix = agentMessageEntity.taskCode ? `[${agentMessageEntity.taskCode}] ` : ''
  const { createdAt, executionId, recipientAgentId, type } = agentMessageEntity.toProps()
  const metadata = [type, createdAt.toISOString(), executionId, recipientAgentId ? '→ ' + recipientAgentId : undefined].filter(Boolean).join(' · ')
  return `${agentIdentity.emoji} *${agentIdentity.name} · ${agentIdentity.title}*\n${taskPrefix}${agentMessageEntity.content}\n${metadata}`
}
