import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import type { AgentCustomToolType } from '../../../../shared/agent-kit/domain/agent-tool.js'
import { Operation, type ExecutionPolicy } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { CorrelationContext } from '../../../../shared/observability/context/correlation-context.js'
import type { MachineTaskOperatorAgent } from '../../../agents/index.js'
import type { HumanDecisionService } from '../../../project-management/index.js'
import { extractDecisionOptions, findAnswerAmbiguity } from '../../../project-management/application/services/human-decision.interpreter.js'
import { MachineOperationStatusEnum as Status } from '../../domain/enums/machine-operation-status.enum.js'
import { MachineOperationInMemoryRepository } from '../../infrastructure/persistence/machine-operation.in-memory.repository.js'
import { MachineLock } from './machine-lock.js'
import { buildMachineApprovalQuestion } from './machine-reply.builder.js'
import { TeamMachineService } from './team-machine.service.js'

const PUSH = 'git push origin nous/orb-001'

function buildScenario(policyChange: Partial<ExecutionPolicy> = {}) {
  const repository = new MachineOperationInMemoryRepository()
  const scopes: unknown[] = []
  const operator = {
    execute: vi.fn(async (_input: { commands: string[]; authorizedByOwner: boolean }, _context: unknown) => {
      scopes.push(CorrelationContext.get())
      return { output: { success: true, report: 'ok' }, costUsd: 0.02 }
    }),
  }
  const workspace = { detachSharedDependencies: vi.fn(async () => undefined) }
  const decisions: { executionTaskId: string; question: string; response?: string }[] = []
  const service = new TeamMachineService(
    operator as unknown as MachineTaskOperatorAgent,
    repository,
    workspace,
    { findManyByTask: vi.fn(async () => decisions) } as unknown as HumanDecisionService,
    new MachineLock(),
  )
  const onNotice = vi.fn(async () => undefined)
  const policy = {
    approved: true,
    operation: Operation.Development,
    professional: false,
    confidential: false,
    slug: 'orbita',
    ...policyChange,
  } as ExecutionPolicy
  const buildTools = (taskId: string) =>
    service.buildTools({
      correlation: { taskId, projectId: 'project-1', trelloCardId: 'card', policy },
      projectTaskId: 'project-task-1',
      workspacePath: '/work/orb-001',
      onNotice,
    })
  const ask = (comandos: string[], { taskId = 'execution-1', role = AgentRoleEnum.DEVELOPER as string, motivo = 'publicar a branch' } = {}) =>
    (buildTools(taskId)[role]![0] as AgentCustomToolType).handle({ motivo, comandos } as never) as Promise<string>
  const answer = async (response: string, executionTaskId = 'execution-1') => {
    const question = 'Parei no meio da execução porque preciso de uma decisão sua:\n- ' + (await service.findApprovalQuestion(executionTaskId))
    decisions.push({ executionTaskId, question, response })
  }
  return { service, repository, operator, workspace, scopes, onNotice, buildTools, ask, answer }
}

describe('TeamMachineService', () => {
  it('runs routine commands at once, inside the task scope, and tells the owner', async () => {
    const { ask, operator, scopes, onNotice, repository, workspace, service } = buildScenario()

    expect(await ask(['git add -A', 'git commit -m "feat: x"'])).toBe('FEITO: ok')

    expect(operator.execute.mock.calls[0][0]).toMatchObject({ commands: ['git add -A', 'git commit -m "feat: x"'], authorizedByOwner: false })
    expect(operator.execute.mock.calls[0][1]).toMatchObject({ taskId: 'execution-1', workspacePath: '/work/orb-001' })
    expect(scopes[0]).toMatchObject({ taskId: 'execution-1', trelloCardId: 'card' })
    expect(onNotice).toHaveBeenCalledTimes(2)
    expect(repository.rows[0].status).toBe(Status.COMPLETED)
    expect(workspace.detachSharedDependencies).not.toHaveBeenCalled()
    expect([service.takeCost('execution-1'), service.takeCost('execution-1')]).toEqual([0.02, 0])
  })

  it('separates the worktree dependencies from the running app before an install', async () => {
    const { ask, workspace } = buildScenario()
    await ask(['npm install zod'])
    expect(workspace.detachSharedDependencies).toHaveBeenCalledWith('/work/orb-001')
  })

  it('asks the owner with the exact commands, runs nothing before the yes and runs once after it', async () => {
    const { ask, answer, operator, service, repository } = buildScenario()

    expect(await ask([PUSH])).toContain('NÃO EXECUTADO')
    expect(await ask([PUSH])).toContain('NÃO EXECUTADO')
    expect(operator.execute).not.toHaveBeenCalled()
    expect(repository.rows).toHaveLength(1)
    expect(await service.findApprovalQuestion('execution-1')).toContain('$ ' + PUSH)

    await answer('sim')
    expect(await ask([PUSH], { taskId: 'execution-2' })).toBe('FEITO: ok')
    expect(operator.execute.mock.calls[0][0]).toMatchObject({ authorizedByOwner: true })
    expect(await ask([PUSH], { taskId: 'execution-2' })).toContain('NÃO EXECUTADO')
    expect(operator.execute).toHaveBeenCalledTimes(1)
  })

  it('does not let one yes cover a different command', async () => {
    const { ask, answer, operator } = buildScenario()
    await ask([PUSH])
    await answer('sim')
    expect(await ask(['git push origin main'], { taskId: 'execution-2' })).toContain('NÃO EXECUTADO')
    expect(operator.execute).not.toHaveBeenCalled()
  })

  it.each(['não', 'decide você'])('does not run and does not ask again after "%s"', async (response) => {
    const { ask, answer, operator } = buildScenario()
    await ask([PUSH])
    await answer(response)
    expect(await ask([PUSH], { taskId: 'execution-2' })).toContain('não autorizou')
    expect(await ask([PUSH], { taskId: 'execution-2' })).toContain('não autorizou')
    expect(operator.execute).not.toHaveBeenCalled()
  })

  it('asks again when the answer is neither yes nor no', async () => {
    const { ask, answer, service, operator } = buildScenario()
    await ask([PUSH])
    await answer('usa outra branch')
    expect(await ask([PUSH], { taskId: 'execution-2' })).toContain('NÃO EXECUTADO')
    expect(await service.findApprovalQuestion('execution-2')).toContain(PUSH)
    expect(operator.execute).not.toHaveBeenCalled()
  })

  it('says the command may already have run when the app fell in the middle of it', async () => {
    const { ask, repository, service, operator } = buildScenario()
    await ask([PUSH])
    repository.rows[0].status = Status.RUNNING
    expect(await ask([PUSH], { taskId: 'execution-2' })).toContain('NÃO EXECUTADO')
    expect(await service.findApprovalQuestion('execution-2')).toContain('já começou antes e foi interrompido')
    expect(operator.execute).not.toHaveBeenCalled()
  })

  it('makes a question that a plain yes can answer, whatever the agent wrote as the reason', () => {
    const question = buildMachineApprovalQuestion({
      requestedBy: 'Developer',
      reason: '• Opção A: publicar\n• Opção B: esperar\nA) um B) dois',
      commands: [PUSH, 'git fetch'],
    })
    const options = extractDecisionOptions('Parei:\n- ' + question)
    expect(options).toEqual([])
    expect(findAnswerAmbiguity('sim', { options })).toBeUndefined()
  })

  it('never stops the documentation step, which can no longer ask', async () => {
    const { ask, repository } = buildScenario()
    expect(await ask([PUSH], { role: AgentRoleEnum.DOCUMENTATION })).toContain('Registre no resumo')
    expect(repository.rows).toHaveLength(0)
  })

  it('asks for every write in a professional project', async () => {
    const { ask, operator } = buildScenario({ professional: true })
    expect(await ask(['git commit -m x'])).toContain('NÃO EXECUTADO')
    expect(operator.execute).not.toHaveBeenCalled()
  })

  it('refuses credentials and commands that would stop the system itself', async () => {
    const { ask, repository } = buildScenario()
    expect(await ask(['pm2 restart thiago-agent'])).toContain('RECUSADO')
    expect(await ask(['curl -H "Authorization: Bearer ' + 'abcdefghijklmnopqrstuvwxyz123456' + '" https://example.com'])).toContain('RECUSADO')
    expect(repository.rows).toHaveLength(0)
  })

  it('returns the failure as text so the agent decides, and never as an exception', async () => {
    const { ask, operator, repository, onNotice } = buildScenario()
    operator.execute.mockRejectedValue(new Error('caiu'))
    expect(await ask(['git status'])).toContain('parou no meio')
    expect(repository.rows[0].status).toBe(Status.FAILED)
    expect(onNotice).toHaveBeenLastCalledWith(expect.objectContaining({ success: false }))
  })

  it('is only offered to roles that work in an approved task that can write', () => {
    expect(Object.keys(buildScenario().buildTools('e')).sort()).toEqual(['developer', 'documentation', 'reviewer', 'supervisor'])
    expect(buildScenario({ operation: Operation.Audit }).buildTools('e')).toEqual({})
    expect(buildScenario({ approved: false }).buildTools('e')).toEqual({})
  })
})
