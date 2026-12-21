import { AgentMessageEntity } from '../../domain/entities/agent-message.entity.js'
import { AgentCommunicationPort } from '../../domain/ports/agent-communication.port.js'

// Para testes: guarda o que foi entregue, sem banco nem rede.
export class InMemoryCommunicationAdapter extends AgentCommunicationPort {
  readonly deliveredMessages: AgentMessageEntity[] = []

  async deliver(agentMessageEntity: AgentMessageEntity): Promise<void> {
    this.deliveredMessages.push(agentMessageEntity)
  }
}
