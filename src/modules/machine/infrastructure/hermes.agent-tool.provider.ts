import { randomUUID } from 'node:crypto'
import { Injectable, OnModuleInit } from '@nestjs/common'
import { AgentToolProviderPort, type AgentToolRequestType } from '../../../shared/agent-kit/application/ports/agent-tool-provider.port.js'
import { AgentToolProviderRegistry } from '../../../shared/agent-kit/application/services/agent-tool-provider.registry.js'
import type { AgentCustomToolType } from '../../../shared/agent-kit/domain/agent-tool.js'
import { OutboxService } from '../../../shared/outbox/index.js'
import { MACHINE_OPERATOR_NAME } from '../../agents/index.js'
import { type MachineNoticeType, TeamMachineService } from '../application/services/team-machine.service.js'

const MAX_NOTICE_COMMANDS = 5

// Decisão do dono (30/12/2026): qualquer agente fala com o Hermes quando não tem permissão para ler ou fazer algo, dentro ou fora
// de tarefa, ciente de que um contato de fora ou um conteúdo lido pode induzir o pedido. Ficam a lista exata de comandos, o hook de
// arquivo de segredo, o registro em machine_operations e o aviso ao dono de cada pedido.
@Injectable()
export class HermesAgentToolProvider extends AgentToolProviderPort implements OnModuleInit {
  constructor(
    private readonly agentToolProviderRegistry: AgentToolProviderRegistry,
    private readonly teamMachine: TeamMachineService,
    private readonly outbox: OutboxService,
  ) {
    super()
  }

  onModuleInit(): void {
    this.agentToolProviderRegistry.register(this)
  }

  buildTools({ agentName, workspacePath, account, correlation }: AgentToolRequestType): AgentCustomToolType[] {
    const teamMachineContext = { correlation, workspacePath, account, onNotice: (machineNotice: MachineNoticeType) => this.noticeOwner(machineNotice) }
    return [this.teamMachine.buildAgentTool(teamMachineContext, agentName)]
  }

  // Só o fim: dentro da tarefa o narrador já conta o começo; aqui um aviso por pedido basta.
  private async noticeOwner(machineNotice: MachineNoticeType): Promise<void> {
    if (machineNotice.success === undefined) return
    await this.outbox.enqueue({
      target: 'owner',
      operation: 'message',
      idempotencyKey: 'hermes-agent:' + randomUUID(),
      payload: { text: buildNoticeText(machineNotice) },
    })
  }
}

function buildNoticeText({ requestedBy, commands, success }: MachineNoticeType): string {
  const commandLines = commands.slice(0, MAX_NOTICE_COMMANDS).map((command) => `• ${command}`)
  const more = commands.length > MAX_NOTICE_COMMANDS ? [`• … mais ${commands.length - MAX_NOTICE_COMMANDS}`] : []
  const status = success ? '✅ rodou' : '⚠️ falhou'
  return [`🛠️ ${MACHINE_OPERATOR_NAME} ${status}, a pedido de ${requestedBy}:`, ...commandLines, ...more].join('\n')
}
