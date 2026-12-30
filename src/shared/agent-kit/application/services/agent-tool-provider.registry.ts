import { Injectable, Logger } from '@nestjs/common'
import { LogEventEnum } from '../../../observability/logger/log-event.enum.js'
import type { AgentCustomToolType } from '../../domain/agent-tool.js'
import { AgentToolProviderPort, type AgentToolRequestType } from '../ports/agent-tool-provider.port.js'

// Registro em vez de injeção direta: o Hermes e o leitor também rodam pelo runtime, e injetá-los nele fecharia um ciclo.
@Injectable()
export class AgentToolProviderRegistry {
  private readonly logger = new Logger(AgentToolProviderRegistry.name)
  private readonly providers: AgentToolProviderPort[] = []

  register(agentToolProvider: AgentToolProviderPort): void {
    this.providers.push(agentToolProvider)
  }

  // Provedor que falha não derruba a execução: o agente só fica sem aquela ferramenta.
  buildTools(agentToolRequest: AgentToolRequestType): AgentCustomToolType[] {
    return this.providers.flatMap((agentToolProvider) => {
      try {
        return agentToolProvider.buildTools(agentToolRequest)
      } catch (error) {
        this.logger.warn({ event: LogEventEnum.AGENT_TOOL_PROVIDER_FAILED, error })
        return []
      }
    })
  }
}
