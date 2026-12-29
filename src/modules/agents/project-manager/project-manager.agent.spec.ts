import { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { WORKSPACE_READ_TOOLS } from '../../../shared/agent-kit/domain/agent-tool.js'
import { ProjectManagerAgent } from './project-manager.agent.js'
import { PLANNING_MAX_TURNS } from './project-manager.definition.js'
import { ProjectManagerModeEnum } from './project-manager.enums.js'
import type { ProjectManagerInputType } from './project-manager.types.js'

function buildAgent() {
  const run = vi.fn(async () => ({ output: { reply: 'ok' }, executionId: 'e1', costUsd: 0, turns: 1, durationMs: 1 }))
  return { run, projectManagerAgent: new ProjectManagerAgent({ run } as unknown as AgentRuntimePort) }
}

function buildInput(overrides: Partial<ProjectManagerInputType> = {}): ProjectManagerInputType {
  return { mode: ProjectManagerModeEnum.PLAN, request: 'filtro de distância', projects: [], tasks: [], recentActivities: [], ...overrides }
}

describe('ProjectManagerAgent', () => {
  it('should plan inside the project directory with read tools and room to investigate', async () => {
    const { run, projectManagerAgent } = buildAgent()

    await projectManagerAgent.execute(buildInput({ workspacePath: '/tmp/orbita' }))

    expect(run).toHaveBeenCalledWith(
      expect.objectContaining({ allowedTools: WORKSPACE_READ_TOOLS, maxTurns: PLANNING_MAX_TURNS, systemPrompt: expect.stringContaining('.claude/rules/') }),
      expect.objectContaining({ workspacePath: '/tmp/orbita' }),
    )
  })

  it('should plan without read tools when the project has no directory, so it never reads the wrong repository', async () => {
    const { run, projectManagerAgent } = buildAgent()

    await projectManagerAgent.execute(buildInput())

    expect(run).toHaveBeenCalledWith(expect.objectContaining({ allowedTools: [] }), expect.objectContaining({ workspacePath: undefined }))
  })

  it('should read the other allowed folders when planning, and never when answering a status question', async () => {
    const { run, projectManagerAgent } = buildAgent()
    const folders = { workspacePath: '/tmp/orbita', readablePaths: ['/home/u/Downloads'] }

    await projectManagerAgent.execute(buildInput(folders))
    await projectManagerAgent.execute(buildInput({ ...folders, mode: ProjectManagerModeEnum.ANSWER }))

    expect(run).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ allowedTools: expect.arrayContaining([...WORKSPACE_READ_TOOLS, 'Read(//home/u/Downloads/**)']) }),
      expect.objectContaining({ prompt: expect.stringContaining('/home/u/Downloads') }),
    )
    expect(run).toHaveBeenNthCalledWith(2, expect.objectContaining({ allowedTools: [] }), expect.anything())
  })

  it('should keep status questions cheap: no read tools and two turns', async () => {
    const { run, projectManagerAgent } = buildAgent()

    await projectManagerAgent.execute(buildInput({ mode: ProjectManagerModeEnum.ANSWER, workspacePath: '/tmp/orbita' }))

    expect(run).toHaveBeenCalledWith(expect.objectContaining({ allowedTools: [], maxTurns: 2 }), expect.anything())
  })
})
