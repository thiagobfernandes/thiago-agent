import { McpServerConfig } from '@anthropic-ai/claude-agent-sdk'
import { AgentMcpServerAccessType, AgentMcpServerEnum } from '../domain/agent-mcp-server.js'
import { AgentMcpServersEnvironmentType } from './agent-mcp-servers-environment.schema.js'

const ARXIV_SERVER_PACKAGE = 'arxiv-mcp-server'
const TBFERNANDES_COMMAND = 'node'
// Versão fixa: o uvx baixa do PyPI, e uma versão nova entraria sem revisão.
const POSTGRES_SERVER_PACKAGE = 'postgres-mcp==0.3.0'
const CONTEXT7_API_KEY_HEADER = 'Context7-API-Key'

type McpServerConfigBuilderType = (environment: AgentMcpServersEnvironmentType) => McpServerConfig | undefined

const MCP_SERVER_CONFIG_BUILDERS: Record<AgentMcpServerEnum, McpServerConfigBuilderType> = {
  [AgentMcpServerEnum.TBFERNANDES]: buildTbfernandesConfig,
  [AgentMcpServerEnum.ARXIV]: (environment) => ({ type: 'stdio', command: environment.AGENT_MCP_ARXIV_COMMAND, args: [ARXIV_SERVER_PACKAGE] }),
  [AgentMcpServerEnum.CONTEXT7]: buildContext7Config,
  [AgentMcpServerEnum.FORGEJO]: buildForgejoConfig,
  [AgentMcpServerEnum.POSTGRES]: buildPostgresConfig,
}

// Servidor sem configuração fica de fora: o agente roda sem ele em vez de falhar a task inteira.
export function buildExternalMcpServers(
  mcpServerAccesses: readonly AgentMcpServerAccessType[],
  environment: AgentMcpServersEnvironmentType,
): Record<string, McpServerConfig> {
  const mcpServerEntries = mcpServerAccesses
    .map((mcpServerAccess) => [mcpServerAccess.server, MCP_SERVER_CONFIG_BUILDERS[mcpServerAccess.server](environment)] as const)
    .filter((mcpServerEntry): mcpServerEntry is readonly [AgentMcpServerEnum, McpServerConfig] => mcpServerEntry[1] !== undefined)
  return Object.fromEntries(mcpServerEntries)
}

// 'mcp__<servidor>' libera o servidor inteiro; com `tools`, só as ferramentas listadas.
export function buildExternalMcpToolRules(mcpServerAccesses: readonly AgentMcpServerAccessType[], configuredServers: readonly string[]): string[] {
  return mcpServerAccesses
    .filter((mcpServerAccess) => configuredServers.includes(mcpServerAccess.server))
    .flatMap((mcpServerAccess) => buildServerToolRules(mcpServerAccess))
}

function buildServerToolRules(mcpServerAccess: AgentMcpServerAccessType): string[] {
  if (!mcpServerAccess.tools) return [`mcp__${mcpServerAccess.server}`]
  return mcpServerAccess.tools.map((toolName) => `mcp__${mcpServerAccess.server}__${toolName}`)
}

function buildTbfernandesConfig(environment: AgentMcpServersEnvironmentType): McpServerConfig | undefined {
  if (!environment.AGENT_MCP_TBFERNANDES_ENTRY) return undefined
  return { type: 'stdio', command: TBFERNANDES_COMMAND, args: [environment.AGENT_MCP_TBFERNANDES_ENTRY] }
}

function buildContext7Config(environment: AgentMcpServersEnvironmentType): McpServerConfig {
  const headers = environment.CONTEXT7_API_KEY ? { [CONTEXT7_API_KEY_HEADER]: environment.CONTEXT7_API_KEY } : undefined
  return { type: 'http', url: environment.AGENT_MCP_CONTEXT7_URL, headers }
}

function buildForgejoConfig(environment: AgentMcpServersEnvironmentType): McpServerConfig | undefined {
  if (!environment.AGENT_MCP_FORGEJO_URL || !environment.FORGEJO_ACCESS_TOKEN) return undefined
  return {
    type: 'stdio',
    command: environment.AGENT_MCP_FORGEJO_COMMAND,
    args: ['--transport', 'stdio', '--url', environment.AGENT_MCP_FORGEJO_URL],
    env: { FORGEJO_ACCESS_TOKEN: environment.FORGEJO_ACCESS_TOKEN },
  }
}

// A URI tem senha: vai por variável de ambiente, porque argumentos aparecem na lista de processos.
function buildPostgresConfig(environment: AgentMcpServersEnvironmentType): McpServerConfig | undefined {
  if (!environment.AGENT_MCP_POSTGRES_URI) return undefined
  return {
    type: 'stdio',
    command: environment.AGENT_MCP_POSTGRES_COMMAND,
    args: [POSTGRES_SERVER_PACKAGE, '--access-mode=restricted'],
    env: { DATABASE_URI: environment.AGENT_MCP_POSTGRES_URI },
  }
}
