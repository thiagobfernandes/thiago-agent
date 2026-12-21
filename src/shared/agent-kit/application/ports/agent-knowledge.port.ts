import { AgentKnowledgeType } from '../../domain/agent-knowledge.type.js'

export abstract class AgentKnowledgePort {
  // Lança exceção se algum id não existir: o agente não pode rodar sem um conhecimento que declarou.
  abstract findManyByIds(knowledgeIds: readonly string[]): Promise<AgentKnowledgeType[]>
}
