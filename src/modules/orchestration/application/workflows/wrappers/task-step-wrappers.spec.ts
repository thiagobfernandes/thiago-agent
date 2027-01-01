import type { TeamMachineService } from '../../../../machine/index.js'
import { TaskExecutionNodeEnum } from '../../../domain/enums/task-execution-node.enum.js'
import type { TaskExecutionStateType } from '../task-execution.state.js'
import { StepCapabilityEnum, TaskStepWrappers } from './task-step-wrappers.js'

const state = { taskId: 'task-1', trelloCardId: 'card-1' } as unknown as TaskExecutionStateType

describe('TaskStepWrappers', () => {
  it('should return the agent step untouched when it declares no capability', () => {
    const step = vi.fn(async () => ({ totalCostUsd: 1 }))

    expect(new TaskStepWrappers({}).wrap(TaskExecutionNodeEnum.FINALIZER, [], step)).toBe(step)
  })

  it('should add the Hermes cost when the step declares the machine capability', async () => {
    const teamMachine = { takeCost: vi.fn(() => 0.5) } as unknown as TeamMachineService
    const wrapped = new TaskStepWrappers({ teamMachine }).wrap(TaskExecutionNodeEnum.DOCUMENTATION, [StepCapabilityEnum.MACHINE], async () => ({
      totalCostUsd: 1,
    }))

    await expect(wrapped(state)).resolves.toEqual({ totalCostUsd: 1.5 })
  })

  it('should compose capabilities in the fixed order whatever the declared order', async () => {
    const teamMachine = { takeCost: vi.fn(() => 0.5) } as unknown as TeamMachineService
    const wrappers = new TaskStepWrappers({ teamMachine })
    const step = async () => ({ totalCostUsd: 1 })

    const declared = await wrappers.wrap(TaskExecutionNodeEnum.REVIEWER, [StepCapabilityEnum.ADVISOR, StepCapabilityEnum.MACHINE], step)(state)
    const reversed = await wrappers.wrap(TaskExecutionNodeEnum.REVIEWER, [StepCapabilityEnum.MACHINE, StepCapabilityEnum.ADVISOR], step)(state)

    expect(declared).toEqual(reversed)
  })
})
