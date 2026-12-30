import { Injectable } from '@nestjs/common'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { buildPrompt, buildPromptList, buildPromptSection } from '../prompt-section.builder.js'
import { BulkReaderDefinition } from './bulk-reader.definition.js'
import type { BulkReaderInputType, BulkReaderOutputType } from './bulk-reader.types.js'

@Injectable()
export class BulkReaderAgent extends BaseAgent<BulkReaderInputType, BulkReaderOutputType> {
  protected readonly definition = BulkReaderDefinition

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  protected buildPrompt({ requestedBy, question, paths }: BulkReaderInputType): string {
    return buildPrompt([
      buildPromptSection('Quem pergunta', requestedBy),
      buildPromptSection('Pergunta', question),
      ...(paths.length ? [buildPromptSection('Comece por estes arquivos ou pastas', buildPromptList(paths))] : []),
    ])
  }
}
