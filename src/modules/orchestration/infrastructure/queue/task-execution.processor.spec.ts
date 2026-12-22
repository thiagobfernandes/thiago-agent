import { DelayedError, type Job } from 'bullmq'

// O processor lê o ambiente ao ser importado (concorrência do @Processor). Sem isso o teste dependia do .env local.
vi.hoisted(() => {
  process.env.AGENT_WORKSPACE_PATH ??= '/tmp/nous-test-workspace'
})
import { CardPendingError } from '../../../project-management/index.js'
import type { TaskJobDataType } from '../../../tasks/index.js'
import type { ExecuteTaskUseCase } from '../../application/use-cases/execute-task.use-case.js'
import { AgentUsageLimitError } from '../../../../shared/agent-kit/domain/agent-usage-limit.error.js'
import { TaskExecutionProcessor } from './task-execution.processor.js'

it('defers the same BullMQ job with its lock token when the card is unavailable', async () => {
  const useCase = { execute: vi.fn().mockRejectedValue(new CardPendingError()) }
  const processor = new TaskExecutionProcessor(useCase as unknown as ExecuteTaskUseCase)
  const moveToDelayed = vi.fn()
  const job = { id: 'job', data: { taskId: 'queued' }, attemptsStarted: 20, moveToDelayed } as unknown as Job<TaskJobDataType>
  const start = Date.now()
  await expect(processor.process(job, 'lock')).rejects.toBeInstanceOf(DelayedError)
  expect(moveToDelayed).toHaveBeenCalledExactlyOnceWith(expect.any(Number), 'lock')
  expect(moveToDelayed.mock.calls[0][0]).toBeGreaterThanOrEqual(start + 300000)
  expect(moveToDelayed.mock.calls[0][0]).toBeLessThanOrEqual(Date.now() + 300000)
})

it('checks a newly requested movement promptly even after prior delays', async () => {
  const processor = new TaskExecutionProcessor({ execute: vi.fn().mockRejectedValue(new CardPendingError(true)) } as unknown as ExecuteTaskUseCase)
  const moveToDelayed = vi.fn()
  const job = { id: 'job', data: { taskId: 'running' }, attemptsStarted: 8, moveToDelayed } as unknown as Job<TaskJobDataType>
  await expect(processor.process(job, 'lock')).rejects.toBeInstanceOf(DelayedError)
  expect(moveToDelayed.mock.calls[0][0]).toBeLessThanOrEqual(Date.now() + 2000)
})

it('should pause the job until the usage limit resets and mark it as already notified', async () => {
  const resetsAt = new Date(Date.now() + 3_600_000)
  const processor = new TaskExecutionProcessor({ execute: vi.fn().mockRejectedValue(new AgentUsageLimitError(resetsAt)) } as unknown as ExecuteTaskUseCase)
  const moveToDelayed = vi.fn()
  const updateData = vi.fn()
  const job = { id: 'job', data: { taskId: 'running' }, attemptsStarted: 1, moveToDelayed, updateData } as unknown as Job<TaskJobDataType>

  await expect(processor.process(job, 'lock')).rejects.toBeInstanceOf(DelayedError)

  expect(updateData).toHaveBeenCalledWith({ taskId: 'running', pausedForUsageLimit: true })
  expect(moveToDelayed).toHaveBeenCalledExactlyOnceWith(resetsAt.getTime() + 60_000, 'lock')
})

it('should check again in 30 minutes when the provider does not say when the limit resets', async () => {
  const processor = new TaskExecutionProcessor({ execute: vi.fn().mockRejectedValue(new AgentUsageLimitError()) } as unknown as ExecuteTaskUseCase)
  const moveToDelayed = vi.fn()
  const job = { id: 'job', data: { taskId: 'running' }, attemptsStarted: 4, moveToDelayed, updateData: vi.fn() } as unknown as Job<TaskJobDataType>
  const start = Date.now()

  await expect(processor.process(job, 'lock')).rejects.toBeInstanceOf(DelayedError)

  expect(moveToDelayed.mock.calls[0][0]).toBeGreaterThanOrEqual(start + 1_800_000)
  expect(moveToDelayed.mock.calls[0][0]).toBeLessThanOrEqual(Date.now() + 1_800_000)
})
