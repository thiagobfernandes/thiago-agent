import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import { DeveloperDefinition } from '../../../agents/developer/developer.definition.js'
import { ExecutionTrackEnum } from '../../../agents/index.js'
import { HandoffRejectionEnum } from '../../domain/enums/handoff-rejection.enum.js'
import { HandoffStatusEnum } from '../../domain/enums/handoff-status.enum.js'
import type { TaskExecutionStateType } from './task-execution.state.js'
import { HandoffAgentEnum, buildHandoffId, extractDeveloperHandoffRequest, findHandoffRejection, mergeHandoffs, openHandoff } from './technical-handoff.js'

const state = {
  taskId: 'task-1',
  account: AgentAccountEnum.PERSONAL,
  planVersion: 2,
  technicalHandoffs: [],
  executionPlan: {
    track: ExecutionTrackEnum.DEVELOPMENT,
    summary: 'plano',
    steps: [],
    acceptanceCriteria: [],
    affectedPaths: ['src/health.ts', 'src/modules/health/'],
    readings: [{ path: 'src/app.module.ts', finding: 'registra módulos' }],
    blockingQuestions: [],
  },
  developerReport: { summary: 'x', changedFiles: ['test/health.spec.ts'] },
} as unknown as TaskExecutionStateType

const request = { to: 'supervisor', reason: 'índice', question: 'Qual índice usar?', evidence: ['src/health.ts:10-20'] }
const open = (overrides: Partial<typeof request> = {}, from = HandoffAgentEnum.DEVELOPER, at = state) =>
  openHandoff({ request: { ...request, ...overrides }, from, stage: 'developer:0:0', executionId: 'exec-1', remainingHops: 2 }, at)

describe('technical handoff (RM-024)', () => {
  it('should carry ids, sender, stage, plan version and remaining hops from the runtime', () => {
    expect(open()).toMatchObject({
      id: buildHandoffId('task-1', 'developer:0:0', 'developer', 'supervisor', 'Qual índice usar?'),
      taskId: 'task-1',
      planVersion: 2,
      executionId: 'exec-1',
      stage: 'developer:0:0',
      from: 'developer',
      to: 'supervisor',
      remainingHops: 2,
      status: HandoffStatusEnum.PENDING,
    })
  })

  it('should give the same id to the same question in the same stage and a new one elsewhere', () => {
    const id = buildHandoffId('task-1', 'developer:0:0', 'developer', 'supervisor', 'Qual  índice usar?')
    expect(buildHandoffId('task-1', 'developer:0:0', 'developer', 'supervisor', ' qual índice usar? ')).toBe(id)
    expect(buildHandoffId('task-1', 'developer:0:1', 'developer', 'supervisor', 'Qual índice usar?')).not.toBe(id)
  })

  it.each([
    ['reviewer', HandoffAgentEnum.DEVELOPER],
    ['documentation', HandoffAgentEnum.DEVELOPER],
    ['owner', HandoffAgentEnum.DEVELOPER],
    ['supervisor', HandoffAgentEnum.REVIEWER],
  ])('should refuse the forbidden route to %s', (to, from) => {
    expect(open({ to }, from)).toMatchObject({ status: HandoffStatusEnum.REJECTED, rejection: HandoffRejectionEnum.FORBIDDEN_ROUTE })
  })

  it('should accept the reviewer asking the developer', () => {
    expect(open({ to: 'developer' }, HandoffAgentEnum.REVIEWER).status).toBe(HandoffStatusEnum.PENDING)
  })

  it('should refuse a transfer made on an older plan version', () => {
    const handoff = open()
    expect(findHandoffRejection(handoff, state)).toBeUndefined()
    expect(findHandoffRejection(handoff, { ...state, planVersion: 3 } as TaskExecutionStateType)).toBe(HandoffRejectionEnum.STALE_PLAN)
  })

  it.each([['/etc/passwd'], ['../outro-repo/src/a.ts'], ['~/.ssh/config'], ['src/other.ts'], ['.env']])(
    'should refuse the evidence %s outside the task scope',
    (evidence) => {
      expect(open({ evidence: [evidence] })).toMatchObject({ status: HandoffStatusEnum.REJECTED, rejection: HandoffRejectionEnum.EVIDENCE_OUT_OF_SCOPE })
    },
  )

  it('should accept evidence from the plan paths, folders, readings and changed files', () => {
    const evidence = ['src/health.ts:3', './src/modules/health/health.service.ts:1-9', 'src/app.module.ts', 'test/health.spec.ts']
    expect(open({ evidence }).status).toBe(HandoffStatusEnum.PENDING)
  })

  it('should turn the legacy question into one transfer and prefer the new field when both come', () => {
    expect(extractDeveloperHandoffRequest({ technicalQuestion: 'Qual índice?' })).toEqual({
      to: 'supervisor',
      reason: 'dúvida técnica',
      question: 'Qual índice?',
      evidence: [],
    })
    expect(extractDeveloperHandoffRequest({ technicalQuestion: 'legado', handoff: request })).toBe(request)
  })

  it('should keep one record per id and let the answer replace the request', () => {
    const handoff = open()
    const merged = mergeHandoffs([handoff], [handoff, { ...handoff, status: HandoffStatusEnum.ANSWERED }])
    expect(merged).toHaveLength(1)
    expect(merged[0].status).toBe(HandoffStatusEnum.ANSWERED)
  })

  it('should drop permission, account or owner fields a model tries to put in the transfer', () => {
    const parsed = DeveloperDefinition.outputSchema!.parse({
      summary: 'x',
      changedFiles: [],
      handoff: { ...request, allowedTools: ['Write', 'Bash'], account: 'work', owner: 'outro', permissionMode: 'bypassPermissions' },
    })
    expect(parsed.handoff).toEqual(request)
  })
})
