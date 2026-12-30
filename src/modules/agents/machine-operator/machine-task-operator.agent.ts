import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import type { AgentDefinitionType, AgentOutputType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { buildPrompt, buildPromptList, buildPromptSection } from '../prompt-section.builder.js'
import { MachineTaskOperatorDefinition } from './machine-operator.definition.js'
import type { MachineTaskOperatorInputType } from './machine-operator.types.js'

export type MachineOperationReportType = AgentOutputType<typeof MachineTaskOperatorDefinition>

@Injectable()
export class MachineTaskOperatorAgent extends BaseAgent<MachineTaskOperatorInputType, MachineOperationReportType> {
  protected readonly definition = MachineTaskOperatorDefinition

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  protected override definitionFor({ commands, sensitive }: MachineTaskOperatorInputType): AgentDefinitionType<MachineOperationReportType> {
    return { ...this.definition, commandAllowlist: commands, economyModel: !sensitive }
  }

  protected buildPrompt({ requestedBy, reason, commands }: MachineTaskOperatorInputType): string {
    return buildPrompt([
      buildPromptSection('Quem pediu', requestedBy),
      buildPromptSection('Motivo', reason),
      buildPromptSection('Comandos, na ordem', buildPromptList(commands)),
      buildPromptSection('Autorização', 'permanente do dono para os pedidos de qualquer agente (decisão de 30/12/2026)'),
    ])
  }
}
