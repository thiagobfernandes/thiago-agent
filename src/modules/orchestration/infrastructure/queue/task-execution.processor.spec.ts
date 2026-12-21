import { DelayedError, type Job } from 'bullmq'
import { CardPendingError } from '../../../project-management/index.js'
import type { TaskJobDataType } from '../../../tasks/index.js'
import type { ExecuteTaskUseCase } from '../../application/use-cases/execute-task.use-case.js'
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
