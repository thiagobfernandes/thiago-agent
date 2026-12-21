import type { AgentRuntimePort } from '../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { DeveloperAgent } from '../developer/developer.agent.js'
import { ReviewerAgent } from '../reviewer/reviewer.agent.js'
import { ExecutionTrackEnum } from './execution-track.enum.js'
import { SupervisorDefinition } from './supervisor.definition.js'

const plan = {
  track: ExecutionTrackEnum.DEVELOPMENT,
  summary: 'Alterar um agente',
  steps: [{ title: 'Ajustar o agente', detail: 'Atualizar a definição' }],
  acceptanceCriteria: [],
  affectedPaths: [],
  blockingQuestions: [],
}

function parsePlan(projectGuides?: string[]) {
  return SupervisorDefinition.outputSchema!.parse({ ...plan, steps: [{ ...plan.steps[0], projectGuides }] })
}

describe('project guides in execution plans', () => {
  it('carries the same step references to the developer and the reviewer', async () => {
    const guides = ['.claude/skills/new-agent/SKILL.md', '.claude/rules/06-agents-and-workflows.md']
    const executionPlan = parsePlan(guides)
    const run = vi.fn().mockResolvedValue({})
    const runtime = { run } satisfies AgentRuntimePort
    const input = { request: plan.summary, executionPlan }
    await new DeveloperAgent(runtime).execute({ ...input, reviewIssues: [] })
    await new ReviewerAgent(runtime).execute({ ...input, developerSummary: 'feito', changedFiles: [] })
    for (const [, { prompt }] of run.mock.calls) {
      expect(prompt).toContain(`Ajustar o agente: Atualizar a definição\n  Referências do workspace: ${guides.join(', ')}`)
    }
    expect(run).toHaveBeenCalledTimes(2)
  })

  it('accepts plans created without project guides', () => {
    expect(SupervisorDefinition.outputSchema!.parse(plan)).toEqual(plan)
  })

  it.each(['.claude/settings.json', '.claude/rules/../../other.md', '/tmp/SKILL.md'])('rejects unrelated paths like %s', (path) => {
    expect(() => parsePlan([path])).toThrow()
  })
})
