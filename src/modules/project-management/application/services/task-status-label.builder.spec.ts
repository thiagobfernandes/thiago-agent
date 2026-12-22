import { ProjectTaskStatusEnum } from '../../domain/enums/project-task-status.enum.js'
import { describeTaskStatus } from './task-status-label.builder.js'

describe('describeTaskStatus', () => {
  it('should describe every status in plain Portuguese, never with the stored enum value', () => {
    for (const status of Object.values(ProjectTaskStatusEnum)) {
      const label = describeTaskStatus(status)
      expect(label).toBeTruthy()
      expect(label).not.toContain('_')
      expect(label).not.toBe(status)
    }
  })
})
