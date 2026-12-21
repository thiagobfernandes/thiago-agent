import type { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import type { AgentDefinitionType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { ExecutionTrackEnum } from '../supervisor/execution-track.enum.js'
import { DeveloperAgent } from './developer.agent.js'
import type { DeveloperReportType } from './developer.types.js'

async function definitionFor(track: ExecutionTrackEnum) {
  const run = vi.fn(async (_definition: AgentDefinitionType<DeveloperReportType>) => ({ output: { summary: 'ok', changedFiles: [] } }))
  const agent = new DeveloperAgent({ run } as unknown as AgentRuntimePort)
  await agent.execute({
    request: 'pedido aprovado',
    executionPlan: { track, steps: [], summary: '', acceptanceCriteria: [], affectedPaths: [], blockingQuestions: [] },
    reviewIssues: [],
  })
  return run.mock.calls[0][0]
}

describe('DeveloperAgent task routing', () => {
  it('uses economical read-only research and excludes outbound messages from the parsed report', async () => {
    const definition = await definitionFor(ExecutionTrackEnum.RESEARCH)
    expect(definition.economyModel).toBe(true)
    expect(definition.allowedTools).toContain('WebSearch')
    expect(definition.allowedTools).not.toContain('Write')
    expect(definition.mcpServers?.map(({ server }) => server)).toEqual(['context7'])
    expect(definition.outputSchema?.parse({ summary: 'resposta', changedFiles: [], messages: [], attachments: [] })).toEqual({
      summary: 'resposta',
      changedFiles: [],
    })
  })

  it('prepares a text delivery without any tools and keeps coding on the primary model', async () => {
    const delivery = await definitionFor(ExecutionTrackEnum.TEXT_DELIVERY)
    expect(delivery).toMatchObject({ economyModel: true, allowedTools: [], mcpServers: [], skills: [] })
    const development = await definitionFor(ExecutionTrackEnum.DEVELOPMENT)
    expect(development.economyModel).toBeFalsy()
    expect(development.allowedTools).toContain('Write')
  })
})
