import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { buildPrompt, buildPromptList, buildPromptSection } from '../prompt-section.builder.js'
import { DocumentationDefinition } from './documentation.definition.js'
import { DocumentationInputType, DocumentationReportType } from './documentation.types.js'

@Injectable()
export class DocumentationAgent extends BaseAgent<DocumentationInputType, DocumentationReportType> {
  protected readonly definition = DocumentationDefinition

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  protected buildPrompt(documentationInput: DocumentationInputType): string {
    return buildPrompt([
      buildPromptSection('Solicitação', documentationInput.request),
      buildPromptSection('Resumo das alterações', documentationInput.developerSummary),
      buildPromptSection('Arquivos alterados', buildPromptList(documentationInput.changedFiles)),
    ])
  }
}
