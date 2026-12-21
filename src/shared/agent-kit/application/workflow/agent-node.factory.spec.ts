import { AgentDefinitionType } from '../../domain/agent-definition.type.js'
import { AgentPermissionModeEnum } from '../../domain/agent-permission-mode.enum.js'
import { AgentRoleEnum } from '../../domain/agent-role.enum.js'
import { BaseAgent } from '../base.agent.js'
import { AgentRuntimePort } from '../ports/agent-runtime.port.js'
import { createAgentNode } from './agent-node.factory.js'

class EchoAgent extends BaseAgent<{ text: string }> {
  protected readonly definition: AgentDefinitionType = {
    name: 'echo',
    role: AgentRoleEnum.FINALIZER,
    systemPrompt: 'echo',
    allowedTools: [],
    permissionMode: AgentPermissionModeEnum.DONT_ASK,
    maxTurns: 1,
  }

  protected buildPrompt(input: { text: string }): string {
    return `echo: ${input.text}`
  }
}

describe('createAgentNode', () => {
  it('should map state to agent input and agent result back to a state update when the node runs', async () => {
    const run = vi.fn(async () => ({ output: 'olá', executionId: 'e1', sessionId: 's1', costUsd: 0.01, turns: 1, durationMs: 10 }))
    const agentRuntime = { run } as unknown as AgentRuntimePort
    const node = createAgentNode({
      agent: new EchoAgent(agentRuntime),
      mapContext: (state: { taskId: string; message: string; reply?: string }) => ({ taskId: state.taskId, workspacePath: '/tmp/workspace' }),
      mapInput: (state) => ({ text: state.message }),
      mapOutput: (result) => ({ reply: result.output }),
    })

    const stateUpdate = await node({ taskId: 'task-1', message: 'oi' })

    expect(run).toHaveBeenCalledWith(expect.objectContaining({ name: 'echo' }), {
      prompt: 'echo: oi',
      taskId: 'task-1',
      workspacePath: '/tmp/workspace',
      sessionId: undefined,
    })
    expect(stateUpdate).toEqual({ reply: 'olá' })
  })
})
