import type { CorrelationContextType } from '../../../observability/context/correlation-context.js'
import type { AgentAccountEnum } from '../../domain/agent-account.enum.js'
import type { AgentRoleEnum } from '../../domain/agent-role.enum.js'
import type { AgentCustomToolType } from '../../domain/agent-tool.js'

export type AgentToolRequestType = {
  agentName: string
  agentRole: AgentRoleEnum
  workspacePath: string
  // Conta já roteada para o agente que pede: o auxiliar roda nela, nunca em outra.
  account: AgentAccountEnum
  correlation: CorrelationContextType
  canRead: boolean
}

// Ferramenta oferecida a qualquer agente por um módulo de feature (Hermes, leitor econômico). O kernel não conhece os módulos:
// eles se registram no AgentToolProviderRegistry ao iniciar.
export abstract class AgentToolProviderPort {
  abstract buildTools(agentToolRequest: AgentToolRequestType): AgentCustomToolType[]
}
