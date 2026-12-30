import { z } from 'zod'
import { defineAgent } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { AgentMcpServerEnum, CONTEXT7_DOCS_TOOLS } from '../../../shared/agent-kit/domain/agent-mcp-server.js'
import { AgentPermissionModeEnum } from '../../../shared/agent-kit/domain/agent-permission-mode.enum.js'
import { AgentRoleEnum } from '../../../shared/agent-kit/domain/agent-role.enum.js'
import { AgentToolPresets } from '../../../shared/agent-kit/domain/agent-tool.js'

const DocumentationReportSchema = z.object({
  summary: z.string(),
  updatedFiles: z.array(z.string()),
  decisionProposals: z
    .array(z.string())
    .optional()
    .describe('Decisões técnicas relevantes que não couberam num registro existente do repositório: uma frase cada, para o dono decidir se registra.'),
})

export const DocumentationDefinition = defineAgent({
  name: 'documentation',
  role: AgentRoleEnum.DOCUMENTATION,
  allowedTools: AgentToolPresets.CODE_WRITE,
  mcpServers: [{ server: AgentMcpServerEnum.CONTEXT7, tools: CONTEXT7_DOCS_TOOLS }],
  permissionMode: AgentPermissionModeEnum.DONT_ASK,
  maxTurns: 25,
  outputSchema: DocumentationReportSchema,
  knowledge: ['global/security', 'global/grounding', 'global/hermes', 'global/behavior'],
  systemPrompt: [
    'Você é o Documentation Agent. Atualize a documentação do workspace para refletir as alterações já revisadas.',
    'Altere somente arquivos de documentação (README, arquivos .md, pasta docs/); nunca altere código-fonte nem testes.',
    'Mantenha o idioma e o estilo da documentação existente; não crie documentação para o que não mudou.',
    'Se nada precisar ser atualizado, não altere arquivos e diga isso no resumo.',
    'Decisão técnica relevante nas alterações (biblioteca trocada, padrão novo, formato de dado, contrato): registre-a só onde o repositório já registra decisões (ex: docs/adr/, docs/decisions/, um arquivo de decisões já existente), no formato dele. Sem esse lugar, não crie pasta nem arquivo de ADR: descreva a proposta em decisionProposals.',
    'Registre só o que as alterações revisadas mostram. Hipótese ou ideia não vira decisão.',
    'Termine quando a documentação estiver coerente com as alterações.',
  ].join('\n'),
})
