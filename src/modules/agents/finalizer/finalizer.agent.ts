import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { buildPrompt, buildPromptList, buildPromptSection } from '../prompt-section.builder.js'
import { FinalizerDefinition } from './finalizer.definition.js'
import { FinalizerInputType } from './finalizer.types.js'

@Injectable()
export class FinalizerAgent extends BaseAgent<FinalizerInputType> {
  protected readonly definition = FinalizerDefinition

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  protected buildPrompt(finalizerInput: FinalizerInputType): string {
    return buildPrompt([
      buildPromptSection('Solicitação', finalizerInput.request),
      ...(finalizerInput.planSummary ? [buildPromptSection('Plano (objetivo)', finalizerInput.planSummary)] : []),
      buildPromptSection('O que foi feito', finalizerInput.developerSummary),
      buildPromptSection('Arquivos alterados', buildPromptList(finalizerInput.changedFiles)),
      buildPromptSection(
        'Pendências de revisão em aberto',
        buildPromptList(finalizerInput.openReviewIssues.map((reviewIssue) => `${reviewIssue.file}: ${reviewIssue.detail}`)),
      ),
      buildPromptSection('Documentação', finalizerInput.documentationSummary),
      ...(finalizerInput.visualDeliveryNote ? [buildPromptSection('Entrega da peça visual', finalizerInput.visualDeliveryNote)] : []),
      ...(finalizerInput.verificationNote ? [buildPromptSection('Aviso de verificação (anexado automaticamente)', finalizerInput.verificationNote)] : []),
    ])
  }
}
