import { Injectable } from '@nestjs/common'
import { AgentMentionType } from '../../domain/types/agent-mention.type.js'

export type AgentMentionHandlerType = (agentMention: AgentMentionType) => Promise<string | undefined>

// O módulo que entende a pergunta (gestão de projetos) se inscreve aqui; a comunicação não depende dele.
@Injectable()
export class AgentMentionSubscriptionService {
  private agentMentionHandler?: AgentMentionHandlerType

  subscribe(agentMentionHandler: AgentMentionHandlerType): void {
    this.agentMentionHandler = agentMentionHandler
  }

  async handle(agentMention: AgentMentionType): Promise<string | undefined> {
    return this.agentMentionHandler?.(agentMention)
  }
}
