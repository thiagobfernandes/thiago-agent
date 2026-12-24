import { AgentUsageLimitError } from '../../../../shared/agent-kit/domain/agent-usage-limit.error.js'
import type { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { TransientStepError, WorkflowJournal, findFailedNode } from './workflow-journal.js'

function buildJournal() {
  const query = vi.fn(async (sql: string) => (sql.startsWith('INSERT') ? [{ node_key: 'developer' }] : []))
  return { journal: new WorkflowJournal({ manager: { query } } as unknown as TransactionalManager), query }
}

describe('WorkflowJournal', () => {
  it('should release the step claim when the agent hits the usage limit so the resume runs the step again', async () => {
    const { journal, query } = buildJournal()

    await expect(journal.run('task', 'developer', true, () => Promise.reject(new AgentUsageLimitError()))).rejects.toBeInstanceOf(AgentUsageLimitError)

    expect(query).toHaveBeenLastCalledWith('DELETE FROM workflow_steps WHERE task_id=$1 AND node_key=$2 AND result IS NULL', ['task', 'developer'])
  })

  it('should release the claim when a step fails in process so the retry runs it again', async () => {
    const { journal, query } = buildJournal()

    await expect(journal.run('task', 'developer', true, () => Promise.reject(new Error('boom')))).rejects.toThrow('boom')

    expect(query).toHaveBeenLastCalledWith('DELETE FROM workflow_steps WHERE task_id=$1 AND node_key=$2 AND result IS NULL', ['task', 'developer'])
  })

  it('should treat only provider and network errors as a temporary integration failure, never an error of the agent itself', async () => {
    const { journal } = buildJournal()
    const maxTurns = new DomainException('run-agent-supervisor', 'error_max_turns', 'Reached maximum number of turns (15)', ExceptionStatusEnum.INTERNAL)

    await expect(journal.run('task', 'supervisor', false, () => Promise.reject(maxTurns))).rejects.toBe(maxTurns)
    await expect(
      journal.run('task', 'supervisor', false, () => Promise.reject(Object.assign(new Error('overloaded'), { status: 529 }))),
    ).rejects.toBeInstanceOf(TransientStepError)
  })

  it('should tag the error with the failed step for the failure history', async () => {
    const { journal } = buildJournal()

    const error = await journal.run('task', 'developer:1:0:false', true, () => Promise.reject(new Error('boom'))).catch((caught: unknown) => caught)

    expect(findFailedNode(error)).toBe('developer:1:0:false')
  })

  it('should release only unfinished claims on an owner resume', async () => {
    const { journal, query } = buildJournal()

    await journal.releaseUnfinished('task')

    expect(query).toHaveBeenCalledWith('DELETE FROM workflow_steps WHERE task_id=$1 AND result IS NULL', ['task'])
  })
})
