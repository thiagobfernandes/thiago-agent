import Joi from 'joi'

export type AgentMcpServersEnvironmentType = {
  AGENT_MCP_TBFERNANDES_ENTRY: string
  AGENT_MCP_ARXIV_COMMAND: string
  AGENT_MCP_CONTEXT7_URL: string
  CONTEXT7_API_KEY?: string
  AGENT_MCP_FORGEJO_COMMAND: string
  AGENT_MCP_FORGEJO_URL?: string
  FORGEJO_ACCESS_TOKEN?: string
  AGENT_MCP_POSTGRES_COMMAND: string
  AGENT_MCP_POSTGRES_URI?: string
}

export const AgentMcpServersEnvironmentSchema = Joi.object<AgentMcpServersEnvironmentType>({
  AGENT_MCP_TBFERNANDES_ENTRY: Joi.string().allow('').default(''),
  AGENT_MCP_ARXIV_COMMAND: Joi.string().default('uvx'),
  AGENT_MCP_CONTEXT7_URL: Joi.string().uri().default('https://mcp.context7.com/mcp'),
  CONTEXT7_API_KEY: Joi.string().allow(''),
  AGENT_MCP_FORGEJO_COMMAND: Joi.string().default('forgejo-mcp'),
  AGENT_MCP_FORGEJO_URL: Joi.string().uri().empty(''),
  FORGEJO_ACCESS_TOKEN: Joi.string().empty(''),
  AGENT_MCP_POSTGRES_COMMAND: Joi.string().default('uvx'),
  AGENT_MCP_POSTGRES_URI: Joi.string()
    .uri({ scheme: ['postgres', 'postgresql'] })
    .empty(''),
})
