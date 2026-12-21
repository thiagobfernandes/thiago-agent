import { Injectable } from '@nestjs/common'
import { AgentMessageEntity } from '../../domain/entities/agent-message.entity.js'
import { AgentCommunicationPort } from '../../domain/ports/agent-communication.port.js'

export type AgentMessageListenerType = (agentMessageEntity: AgentMessageEntity) => Promise<void> | void

// Entrega no próprio processo: a mensagem já está persistida, então um agente que reinicia lê o histórico do banco.
@Injectable()
export class InternalCommunicationAdapter extends AgentCommunicationPort {
  private readonly listenersByRecipient = new Map<string, AgentMessageListenerType[]>()

  listen(recipientAgentId: string, agentMessageListener: AgentMessageListenerType): void {
    this.listenersByRecipient.set(recipientAgentId, [...(this.listenersByRecipient.get(recipientAgentId) ?? []), agentMessageListener])
  }

  async deliver(agentMessageEntity: AgentMessageEntity): Promise<void> {
    if (!agentMessageEntity.recipientAgentId) return
    for (const agentMessageListener of this.listenersByRecipient.get(agentMessageEntity.recipientAgentId) ?? []) {
      await agentMessageListener(agentMessageEntity)
    }
  }
}
