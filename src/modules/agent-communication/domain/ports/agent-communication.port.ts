import { AgentMessageEntity } from '../entities/agent-message.entity.js'

// Entrega interna ao agente destinatário: independe do Slack, que é só visualização.
export abstract class AgentCommunicationPort {
  abstract deliver(agentMessageEntity: AgentMessageEntity): Promise<void>
}
