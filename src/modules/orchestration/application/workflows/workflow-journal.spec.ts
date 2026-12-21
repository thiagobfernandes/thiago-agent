import { AgentUsageLimitError } from '../../../../shared/agent-kit/domain/agent-usage-limit.error.js'
import type { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { WorkflowJournal } from './workflow-journal.js'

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

  it('should keep the claim when a writing step fails for another reason', async () => {
    const { journal, query } = buildJournal()

    await expect(journal.run('task', 'developer', true, () => Promise.reject(new Error('boom')))).rejects.toThrow('boom')

    expect(query.mock.calls.some(([sql]) => String(sql).startsWith('DELETE'))).toBe(false)
  })
})
