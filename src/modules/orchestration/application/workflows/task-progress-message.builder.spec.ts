import { ExecutionTrackEnum } from '../../../agents/index.js'
import type { TaskExecutionStateType } from './task-execution.state.js'
import { TaskExecutionNodeEnum as Node } from './task-execution.workflow.js'
import { buildAdvisorText, buildMachineNoticeText, buildStepFinishedText, buildStepStartedText } from './task-progress-message.builder.js'

const executionPlan = {
  track: ExecutionTrackEnum.DEVELOPMENT,
  summary: 'criar GET /health',
  steps: [{ title: 'Criar a rota', detail: 'x' }],
  acceptanceCriteria: [],
  affectedPaths: [],
  blockingQuestions: [],
}

const buildState = (state: Partial<TaskExecutionStateType> = {}) => ({ executionPlan, reviewRounds: 0, questionRounds: 0, ...state }) as TaskExecutionStateType

describe('buildStepStartedText', () => {
  it.each([
    [Node.SUPERVISOR, {}, 'Supervisor', 'montando os passos'],
    [Node.DEVELOPER, {}, 'Developer', 'implementando 1 passo'],
    [Node.DEVELOPER, { reviewVerdict: { approved: false, issues: [{ file: 'a', detail: 'b' }] } }, 'Developer', 'corrigindo 1 ponto da revisão'],
    [Node.DEVELOPER, { executionPlan: { ...executionPlan, track: ExecutionTrackEnum.RESEARCH } }, 'Developer', 'pesquisando'],
    [Node.REVIEWER, { reviewRounds: 1 }, 'Reviewer', 'rodada 2'],
    [Node.DOCUMENTATION, {}, 'Documentation', 'documentação'],
    [Node.FINALIZER, {}, 'Finalizer', 'resumo'],
  ] as const)('names the agent that takes over: %s', (nodeName, state, agentName, expected) => {
    const text = buildStepStartedText(nodeName, buildState(state as unknown as Partial<TaskExecutionStateType>))
    expect(text).toContain(`*${agentName}* começou`)
    expect(text).toContain(expected)
    expect(text).not.toContain('\n')
  })
})

describe('buildStepFinishedText', () => {
  it('says in one short line what each agent delivered', () => {
    const supervisor = buildStepFinishedText({ nodeName: Node.SUPERVISOR, stateUpdate: { executionPlan: { ...executionPlan, summary: 'a '.repeat(900) } } })
    const developer = buildStepFinishedText({ nodeName: Node.DEVELOPER, stateUpdate: { developerReport: { summary: 'feito', changedFiles: ['a.ts'] } } })
    const reviewer = buildStepFinishedText({
      nodeName: Node.REVIEWER,
      stateUpdate: { reviewVerdict: { approved: false, issues: [{ file: 'a.ts', detail: 'x' }] } },
    })

    expect(supervisor).toContain('*Supervisor* terminou: 1 passo.')
    expect(supervisor!.length).toBeLessThan(260)
    expect(developer).toContain('*Developer* terminou: 1 arquivo alterado.')
    expect(reviewer).toContain('*Reviewer* terminou: 1 ponto para ajustar.')
  })

  it('stays silent when the step stopped with a question, because the question is the next message', () => {
    const stateUpdate = { executionPlan: { ...executionPlan, blockingQuestions: ['Qual porta?'] } }
    expect(buildStepFinishedText({ nodeName: Node.SUPERVISOR, stateUpdate })).toBeUndefined()
  })

  it('mentions a question inside the team without showing its content', () => {
    const stateUpdate = { developerReport: { summary: '', changedFiles: [], technicalQuestion: 'Edit ou Write?' } }
    const text = buildStepFinishedText({ nodeName: Node.DEVELOPER, stateUpdate })
    expect(text).toContain('passou pro Supervisor')
    expect(text).not.toContain('Edit ou Write')
  })
})

describe('buildMachineNoticeText', () => {
  it('tells who asked Hermes, which commands and how it ended', () => {
    const commands = ['git fetch', 'npm install zod', 'git add -A', 'git status']
    expect(buildMachineNoticeText({ requestedBy: 'Developer', commands })).toMatch(/começou, a pedido do Developer:\n\$ git fetch\n[^]*_e mais 1_$/)
    expect(buildMachineNoticeText({ requestedBy: 'Developer', commands, success: true })).toContain('terminou')
    expect(buildMachineNoticeText({ requestedBy: 'Developer', commands, success: false })).toContain('não conseguiu')
  })
})

it('shows the owner what Argos answered in their place', () => {
  expect(buildAdvisorText({ advisorAnswers: [] })).toBeUndefined()
})
