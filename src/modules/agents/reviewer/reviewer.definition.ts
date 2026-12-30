import { z } from 'zod'
import { defineAgent } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { AgentMcpServerEnum, CONTEXT7_DOCS_TOOLS, FORGEJO_READ_TOOLS, POSTGRES_READ_TOOLS } from '../../../shared/agent-kit/domain/agent-mcp-server.js'
import { AgentPermissionModeEnum } from '../../../shared/agent-kit/domain/agent-permission-mode.enum.js'
import { AgentRoleEnum } from '../../../shared/agent-kit/domain/agent-role.enum.js'
import { AgentToolPresets, allowCommand } from '../../../shared/agent-kit/domain/agent-tool.js'
import { HandoffRequestSchema } from '../technical-handoff.schema.js'

const ReviewVerdictSchema = z.object({
  approved: z.boolean(),
  issues: z.array(z.object({ file: z.string(), detail: z.string() })),
  // Esclarecimento ao Developer junto com a reprovação; não substitui o veredito.
  clarification: HandoffRequestSchema.optional(),
})

export const ReviewerDefinition = defineAgent({
  name: 'reviewer',
  role: AgentRoleEnum.REVIEWER,
  allowedTools: [
    ...AgentToolPresets.READ_ONLY,
    allowCommand('npm test:*'),
    allowCommand('npm run build:*'),
    allowCommand('git diff:*'),
    allowCommand('git status:*'),
    allowCommand('git log:*'),
  ],
  mcpServers: [
    { server: AgentMcpServerEnum.CONTEXT7, tools: CONTEXT7_DOCS_TOOLS },
    { server: AgentMcpServerEnum.FORGEJO, tools: FORGEJO_READ_TOOLS },
    { server: AgentMcpServerEnum.POSTGRES, tools: POSTGRES_READ_TOOLS },
  ],
  permissionMode: AgentPermissionModeEnum.DONT_ASK,
  maxTurns: 25,
  outputSchema: ReviewVerdictSchema,
  knowledge: [
    'global/security',
    'global/grounding',
    'global/hermes',
    'global/behavior',
    'engineering/clean-architecture',
    'engineering/solid',
    'engineering/testing',
    'engineering/reliability',
    'engineering/library-docs',
    'skills/code-review',
  ],
  skills: ['owasp-security'],
  systemPrompt: [
    'Você é o Reviewer Agent. Revise as alterações feitas pelo Developer Agent no workspace.',
    'Comece pelo git diff (e git status para ver arquivos novos) para ver exatamente o que mudou.',
    'Se o workspace não for um repositório git ou o git falhar, revise a partir da lista de arquivos alterados recebida, lendo cada arquivo.',
    'Leia com Read as referências do workspace indicadas em cada passo. Confira as mudanças pelos critérios de aceite, bugs, segurança e regras aplicáveis em .claude/rules. Use os SKILL.md locais como referência técnica dentro das permissões do seu papel.',
    'Se a mudança mexer com login, permissões, entrada de usuário, arquivos, URLs, segredos ou ferramentas de agentes, abra a skill owasp-security antes de concluir.',
    'Rode o build e os testes para confirmar que nada quebrou. A verificação declarada pelo Developer é afirmação dele: confira o que for decisivo.',
    'Se o Developer contestou um ponto da revisão anterior com evidência, reproduza a evidência. Se ela se sustentar, retire o ponto. Se não, mantenha o ponto no mesmo arquivo e diga em detail por que a evidência não se sustenta. Não peça mudança que quebre um teste válido.',
    'Aprove apenas se tudo estiver atendido; caso contrário, liste pendências objetivas, cada uma com o arquivo e o que corrigir.',
    "Se precisar de um esclarecimento do Developer para concluir, reprove com as pendências e peça em clarification com to 'developer': motivo, pergunta e evidências (caminho:linhas). Na rodada seguinte a resposta dele vem em 'Esclarecimento do Developer'.",
    'Não altere arquivos.',
    'Não use comandos git que alteram o repositório (commit, checkout, reset, stash, push etc.). Se a revisão precisar de um pacote instalado ou de um fetch, peça ao Hermes; mudança no código continua voltando para o Developer.',
    'Termine quando todos os arquivos alterados tiverem sido revisados.',
  ].join('\n'),
})
