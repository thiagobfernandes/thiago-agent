import { Injectable } from '@nestjs/common'
import type { z } from 'zod'
import { BaseAgent } from '../../../shared/agent-kit/application/base.agent.js'
import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import type { AgentDefinitionType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { allowReadingFolder, WORKSPACE_READ_TOOLS } from '../../../shared/agent-kit/domain/agent-tool.js'
import { buildPrompt, buildPromptSection } from '../prompt-section.builder.js'
import { ArgosAdvisorDefinition, type ArgosAdvisorOutputSchema } from './argos-advisor.definition.js'

export type ArgosAdvisorInputType = {
  request: string
  planSummary: string
  askedBy: string
  questions: string[]
  // Pastas de outros projetos pessoais do dono, além da pasta da tarefa. Vazio em projeto profissional.
  readablePaths: string[]
  // Linhas das regras do projeto que citam a dúvida, achadas sem modelo. Pista: conferir na fonte.
  hints?: string[]
}
export type ArgosAdvisorOutputType = z.infer<typeof ArgosAdvisorOutputSchema>

@Injectable()
export class ArgosAdvisorAgent extends BaseAgent<ArgosAdvisorInputType, ArgosAdvisorOutputType> {
  protected readonly definition = ArgosAdvisorDefinition

  constructor(agentRuntime: AgentRuntimePort) {
    super(agentRuntime)
  }

  protected definitionFor({ readablePaths }: ArgosAdvisorInputType): AgentDefinitionType<ArgosAdvisorOutputType> {
    return { ...this.definition, allowedTools: [...WORKSPACE_READ_TOOLS, ...readablePaths.flatMap(allowReadingFolder)] }
  }

  protected buildPrompt({ request, planSummary, askedBy, questions, readablePaths, hints }: ArgosAdvisorInputType): string {
    return buildPrompt([
      buildPromptSection('Tarefa aprovada e decisões já registradas', request),
      buildPromptSection('Plano em execução', planSummary),
      buildPromptSection('Pastas que você pode ler', ['A pasta atual (a tarefa)', ...readablePaths].join('\n')),
      buildPromptSection(`Perguntas do ${askedBy}`, questions.map((question, index) => `${index + 1}. ${question}`).join('\n')),
      ...(hints?.length ? [buildPromptSection('Trechos das regras do projeto que citam a dúvida (confira na fonte antes de usar)', hints.join('\n'))] : []),
    ])
  }
}
