import { describe, expect, it } from 'vitest'
import { Operation } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'
import { ProjectPriorityEnum } from '../../domain/enums/project-priority.enum.js'
import { ProjectTaskStatusEnum as Status } from '../../domain/enums/project-task-status.enum.js'
import { ProjectTaskTypeEnum } from '../../domain/enums/project-task-type.enum.js'
import { buildProjectQueue } from './project-queue.builder.js'

type TaskFixtureType = { code: string; status?: Status; demandId?: string; approvedAt?: string; executions?: string[]; dependsOn?: string[] }

function buildTask({ code, status = Status.TODO, demandId = code, approvedAt = '2026-12-22T10:00:00Z', executions = [], dependsOn = [] }: TaskFixtureType) {
  const now = new Date()
  return ProjectTaskEntity.restore({
    id: code,
    projectId: 'nous',
    demandId,
    code,
    title: code,
    type: ProjectTaskTypeEnum.FEATURE,
    priority: ProjectPriorityEnum.MEDIUM,
    status,
    functionalRequirements: [],
    technicalRequirements: [],
    acceptanceCriteria: [],
    checklist: [],
    createdBy: 'owner',
    dependsOnTaskIds: dependsOn,
    executionTaskIds: executions,
    externalReferences: {},
    totalCostUsd: 0,
    version: 1,
    createdAt: now,
    updatedAt: now,
    operation: {
      category: Operation.Development,
      cardOnly: false,
      auditRepositories: [],
      fingerprint: code,
      sensitive: false,
      specific: false,
      fetch: false,
      approval: { digest: 'd', owner: 'o', at: approvedAt },
    },
  })
}

describe('buildProjectQueue', () => {
  it('runs one task at a time, the earliest approved first and then in code order', () => {
    const tasks = [
      buildTask({ code: 'NOUS-024', demandId: 'NOUS-023', approvedAt: '2026-12-22T11:00:00Z' }),
      buildTask({ code: 'NOUS-023', approvedAt: '2026-12-22T11:00:00Z' }),
      buildTask({ code: 'NOUS-022', approvedAt: '2026-12-22T10:00:00Z' }),
    ]
    expect(buildProjectQueue(tasks).next?.code).toBe('NOUS-022')
  })

  it('holds the queue while another task of the project is running or parked', () => {
    for (const status of [Status.TODO, Status.IN_DEVELOPMENT, Status.BLOCKED]) {
      const holder = buildTask({ code: 'NOUS-022', status, executions: ['e1'] })
      expect(buildProjectQueue([holder, buildTask({ code: 'NOUS-023' })])).toEqual({ holder })
    }
  })

  it('releases the queue when the earlier task is done or canceled, respecting dependencies', () => {
    const done = buildTask({ code: 'NOUS-022', status: Status.DONE, executions: ['e1'] })
    const canceled = buildTask({ code: 'NOUS-021', status: Status.CANCELED, executions: ['e0'] })
    const waiting = buildTask({ code: 'NOUS-023', dependsOn: ['NOUS-030'] })
    const ready = buildTask({ code: 'NOUS-024' })
    expect(buildProjectQueue([canceled, done, waiting, ready]).next?.code).toBe('NOUS-024')
  })

  it('never schedules a task without approval', () => {
    const unapproved = buildTask({ code: 'NOUS-025' })
    unapproved.setOperation({ ...unapproved.operation!, approval: undefined })
    expect(buildProjectQueue([unapproved])).toEqual({ next: undefined })
  })
})
