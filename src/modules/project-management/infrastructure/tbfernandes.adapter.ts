import { Injectable } from '@nestjs/common'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { z } from 'zod'
import { AgentMcpServerEnum } from '../../../shared/agent-kit/domain/agent-mcp-server.js'
import { AgentMcpServersEnvironmentSchema } from '../../../shared/agent-kit/infrastructure/agent-mcp-servers-environment.schema.js'
import { buildExternalMcpServers } from '../../../shared/agent-kit/infrastructure/agent-mcp-servers.factory.js'
import { createEnvironment } from '../../../shared/infrastructure/configuration/environment.configuration.js'
import { StrategicTrackerPort } from '../domain/ports/strategic-tracker.port.js'
import type { StrategicTaskContentType, StrategicTaskInputType, StrategicTaskStatusEnum } from '../domain/types/strategic-task.type.js'
import { ProjectManagementEnvironmentSchema } from './project-management-environment.schema.js'

const task = z.object({ id: z.uuid(), title: z.string(), status: z.string() })
@Injectable()
export class TbfernandesAdapter extends StrategicTrackerPort {
  private readonly enabled = createEnvironment(ProjectManagementEnvironmentSchema).TBFERNANDES_SYNC_ENABLED
  private readonly config = buildExternalMcpServers([{ server: AgentMcpServerEnum.TBFERNANDES }], createEnvironment(AgentMcpServersEnvironmentSchema))
    .tbfernandes
  isEnabled() {
    return this.enabled && !!this.config
  }
  async read(name: Parameters<StrategicTrackerPort['read']>[0], args: Record<string, string>) {
    return this.call(name, args)
  }
  async listTasks(projectId?: string) {
    return z.array(task).parse(await this.call('list_tasks', projectId ? { projectId } : {}))
  }
  async createTask(input: StrategicTaskInputType) {
    return task.parse(await this.call('create_task', input))
  }
  async updateTask(id: string, content: StrategicTaskContentType) {
    await this.call('update_task', { id, ...content })
  }
  async changeTaskStatus(id: string, status: StrategicTaskStatusEnum) {
    await this.call('change_task_status', { id, status })
  }
  private async call(
    name: Parameters<StrategicTrackerPort['read']>[0] | 'create_task' | 'update_task' | 'change_task_status',
    args: Record<string, unknown>,
  ): Promise<unknown> {
    if ((!name.startsWith('list_') && !this.isEnabled()) || !this.config || !('command' in this.config)) throw new Error('MCP tbfernandes desabilitado')
    const client = new Client({ name: 'nous', version: '1.0.0' })
    try {
      await client.connect(new StdioClientTransport({ command: this.config.command, args: this.config.args, stderr: 'ignore' }), { timeout: 10000 })
      const { tools } = await client.listTools({}, { timeout: 5000 })
      if (!tools.some((tool) => tool.name === name)) throw new Error('Ferramenta ausente')
      const result = await client.callTool({ name, arguments: args }, undefined, { timeout: 20000 })
      const block = z.array(z.object({ type: z.literal('text'), text: z.string() })).parse(result.content)[0]
      if (result.isError || !block) throw new Error()
      return JSON.parse(block.text)
    } catch {
      throw new Error('Falha na ferramenta MCP ' + name)
    } finally {
      await client.close()
    }
  }
}
