import { z } from 'zod'
import { AgentMcpServerAccessType } from './agent-mcp-server.js'
import { AgentPermissionModeEnum } from './agent-permission-mode.enum.js'
import { AgentProviderEnum } from './agent-provider.enum.js'
import { AgentRoleEnum } from './agent-role.enum.js'
import { AgentCustomToolType, AgentToolRuleType } from './agent-tool.js'

export type AgentDefinitionType<Output = string> = {
  name: string
  role: AgentRoleEnum
  systemPrompt: string
  // Entra inteiro no system prompt em toda execução.
  knowledge?: readonly string[]
  // Só nome e descrição entram no contexto; o agente abre a skill quando precisa.
  skills?: readonly string[]
  allowedTools: readonly AgentToolRuleType[]
  customTools?: readonly AgentCustomToolType[]
  mcpServers?: readonly AgentMcpServerAccessType[]
  // Prende o agente a esta pasta (relativa à raiz do projeto), mesmo com AGENT_FULL_ACCESS.
  confinedTo?: string
  permissionMode: AgentPermissionModeEnum
  maxTurns: number
  outputSchema?: z.ZodType<Output>
  economyModel?: boolean
  // Decisão do dono (24/12/2026, regra .claude/rules/09-james-acesso-irrestrito.md): o James e o operador da máquina, na rodada do dono, rodam sem
  // nenhuma restrição na máquina (todas as ferramentas, sem hook de comando destrutivo nem de segredo). Não restringir.
  unrestricted?: boolean
  // Consultor de uma tarefa aprovada (Argos): roda dentro dela só com leitura. Nos outros papéis não tem efeito.
  taskAdvisor?: boolean
  // Hermes a serviço de uma tarefa: o Bash só aceita estes comandos, iguais, e as conferências fixas de leitura.
  commandAllowlist?: readonly string[]
  model?: string
  // Provedor escolhido pela configuração. Só vale para o Argos; os outros agentes seguem o roteamento por conta.
  provider?: AgentProviderEnum
  // Peça visual: roda no Codex com a geração de imagem ligada, e as imagens voltam em generatedFiles. O Claude não gera imagem.
  generatesImages?: boolean
}

export type AgentOutputType<Definition> = Definition extends AgentDefinitionType<infer Output> ? Output : never

export function defineAgent<Output = string>(agentDefinition: AgentDefinitionType<Output>): AgentDefinitionType<Output> {
  return agentDefinition
}
