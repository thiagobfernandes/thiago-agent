import { Injectable, OnModuleInit } from '@nestjs/common'
import { z } from 'zod'
import { AgentToolProviderPort, type AgentToolRequestType } from '../../../shared/agent-kit/application/ports/agent-tool-provider.port.js'
import { AgentToolProviderRegistry } from '../../../shared/agent-kit/application/services/agent-tool-provider.registry.js'
import { type AgentCustomToolType, defineAgentTool } from '../../../shared/agent-kit/domain/agent-tool.js'
import { TokenOptimizationEnvironmentSchema } from '../../../shared/agent-kit/infrastructure/token-optimization-environment.schema.js'
import { BULK_READER_TOOL_NAME } from '../../../shared/agent-kit/infrastructure/token-optimization.hooks.js'
import { createEnvironment } from '../../../shared/infrastructure/configuration/environment.configuration.js'
import { CorrelationContext } from '../../../shared/observability/context/correlation-context.js'
import { BulkReaderAgent } from './bulk-reader.agent.js'
import type { BulkReaderOutputType } from './bulk-reader.types.js'

const MAX_PATHS = 20

// Oferece o leitor econômico a todo agente que já pode ler (AGENT_BULK_READER_DELEGATE). O leitor roda na mesma conta e pasta de
// quem pergunta e grava a própria execução, então o custo dele aparece no relatório junto da tarefa.
@Injectable()
export class BulkReaderToolProvider extends AgentToolProviderPort implements OnModuleInit {
  private readonly environment = createEnvironment(TokenOptimizationEnvironmentSchema)

  constructor(
    private readonly agentToolProviderRegistry: AgentToolProviderRegistry,
    private readonly bulkReaderAgent: BulkReaderAgent,
  ) {
    super()
  }

  onModuleInit(): void {
    this.agentToolProviderRegistry.register(this)
  }

  buildTools(agentToolRequest: AgentToolRequestType): AgentCustomToolType[] {
    if (!this.environment.AGENT_BULK_READER_DELEGATE || !agentToolRequest.canRead) return []
    const bulkReaderTool = defineAgentTool({
      name: BULK_READER_TOOL_NAME,
      description:
        'Pergunta a um modelo econômico sobre arquivos da sua pasta de trabalho, sem trazer os arquivos para o seu contexto. ' +
        'Use para entender arquivo grande, achar onde algo está ou resumir vários arquivos. A resposta vem com arquivo:linha. ' +
        'É pista, não evidência: antes de editar ou de afirmar algo como verificado, leia o trecho citado.',
      input: {
        pergunta: z.string().trim().min(3).max(800).describe('O que você quer saber, de forma específica.'),
        arquivos: z.array(z.string().trim().min(1).max(300)).max(MAX_PATHS).optional().describe('Arquivos ou pastas por onde começar.'),
      },
      handle: async ({ pergunta, arquivos }) => this.ask(agentToolRequest, pergunta, arquivos ?? []),
    })
    return [bulkReaderTool as AgentCustomToolType]
  }

  // O contexto assíncrono não chega garantido ao handler da ferramenta: o escopo de quem pediu vai explícito.
  private async ask(agentToolRequest: AgentToolRequestType, question: string, paths: string[]): Promise<string> {
    const { correlation, workspacePath, account, agentName } = agentToolRequest
    const { output } = await CorrelationContext.run(correlation, () =>
      this.bulkReaderAgent.execute({ requestedBy: agentName, question, paths }, { taskId: correlation.taskId, workspacePath, account }),
    )
    return formatAnswer(output)
  }
}

function formatAnswer({ answer, references }: BulkReaderOutputType): string {
  const lines = references.map(
    (reference) =>
      `- ${reference.file}:${reference.line}${reference.endLine && reference.endLine !== reference.line ? `-${reference.endLine}` : ''} — ${reference.note}`,
  )
  return [answer, ...(lines.length ? ['', 'Referências:', ...lines] : []), '', 'Leia o trecho citado antes de editar ou de dar como verificado.'].join('\n')
}
