import { AgentMcpServerEnum } from '../domain/agent-mcp-server.js'
import { buildExternalMcpServers, buildExternalMcpToolRules } from './agent-mcp-servers.factory.js'

const environment = {
  AGENT_MCP_TBFERNANDES_ENTRY: '/opt/tbfernandes-mcp/src/index.ts',
  AGENT_MCP_ARXIV_COMMAND: 'uvx',
  AGENT_MCP_CONTEXT7_URL: 'https://mcp.context7.com/mcp',
  AGENT_MCP_FORGEJO_COMMAND: 'forgejo-mcp',
  AGENT_MCP_POSTGRES_COMMAND: 'uvx',
}

const mcpServerAccesses = [
  { server: AgentMcpServerEnum.TBFERNANDES, tools: ['list_goals', 'create_goal'] },
  { server: AgentMcpServerEnum.ARXIV },
  { server: AgentMcpServerEnum.CONTEXT7 },
]

describe('buildExternalMcpServers', () => {
  it('should build stdio and http configs for every configured server', () => {
    const mcpServers = buildExternalMcpServers(mcpServerAccesses, { ...environment, CONTEXT7_API_KEY: 'key' })

    expect(mcpServers).toEqual({
      tbfernandes: { type: 'stdio', command: 'node', args: ['/opt/tbfernandes-mcp/src/index.ts'] },
      arxiv: { type: 'stdio', command: 'uvx', args: ['arxiv-mcp-server'] },
      context7: { type: 'http', url: 'https://mcp.context7.com/mcp', headers: { 'Context7-API-Key': 'key' } },
    })
  })

  it('should skip tbfernandes when its entry is not configured', () => {
    const mcpServers = buildExternalMcpServers(mcpServerAccesses, { ...environment, AGENT_MCP_TBFERNANDES_ENTRY: '' })

    expect(Object.keys(mcpServers)).toEqual(['arxiv', 'context7'])
  })
})

describe('servers that need credentials', () => {
  const credentialedAccesses = [{ server: AgentMcpServerEnum.FORGEJO }, { server: AgentMcpServerEnum.POSTGRES }]

  it('should stay off when the credentials are missing', () => {
    expect(buildExternalMcpServers(credentialedAccesses, { ...environment, AGENT_MCP_FORGEJO_URL: 'https://git.example.com' })).toEqual({})
  })

  it('should keep credentials out of the arguments and open the database as read only when configured', () => {
    const mcpServers = buildExternalMcpServers(credentialedAccesses, {
      ...environment,
      AGENT_MCP_FORGEJO_URL: 'https://git.example.com',
      FORGEJO_ACCESS_TOKEN: 'forgejo-token',
      AGENT_MCP_POSTGRES_URI: 'postgresql://reader:pass@localhost/db',
    })

    expect(mcpServers).toEqual({
      forgejo: {
        type: 'stdio',
        command: 'forgejo-mcp',
        args: ['--transport', 'stdio', '--url', 'https://git.example.com'],
        env: { FORGEJO_ACCESS_TOKEN: 'forgejo-token' },
      },
      postgres: {
        type: 'stdio',
        command: 'uvx',
        args: ['postgres-mcp==0.3.0', '--access-mode=restricted'],
        env: { DATABASE_URI: 'postgresql://reader:pass@localhost/db' },
      },
    })
  })
})

describe('buildExternalMcpToolRules', () => {
  it('should allow only the listed tools or the whole server when no tools are listed', () => {
    const toolRules = buildExternalMcpToolRules(mcpServerAccesses, ['tbfernandes', 'arxiv', 'context7'])

    expect(toolRules).toEqual(['mcp__tbfernandes__list_goals', 'mcp__tbfernandes__create_goal', 'mcp__arxiv', 'mcp__context7'])
  })

  it('should not allow tools of servers that were not configured', () => {
    const toolRules = buildExternalMcpToolRules(mcpServerAccesses, ['arxiv'])

    expect(toolRules).toEqual(['mcp__arxiv'])
  })
})
