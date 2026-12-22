import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import { Operation } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { ProjectPriorityEnum } from '../enums/project-priority.enum.js'
import { ProjectTaskStatusEnum as Status } from '../enums/project-task-status.enum.js'
import { ProjectTaskTypeEnum } from '../enums/project-task-type.enum.js'
import { ProjectTaskEntity } from './project-task.entity.js'

const buildTask = (overrides: Partial<Parameters<typeof ProjectTaskEntity.create>[0]> = {}) =>
  ProjectTaskEntity.create({
    projectId: 'project-1',
    code: 'ORB-001',
    title: 'Filtro de distância',
    type: ProjectTaskTypeEnum.FEATURE,
    priority: ProjectPriorityEnum.MEDIUM,
    functionalRequirements: ['Aceitar distância mínima'],
    technicalRequirements: [],
    acceptanceCriteria: ['Sem parâmetros, mesmo resultado'],
    assignedAgent: AgentRoleEnum.DEVELOPER,
    createdBy: 'project_manager',
    checklist: ['Rodar testes'],
    status: Status.AWAITING_APPROVAL,
    ...overrides,
  })

describe('ProjectTaskEntity revision', () => {
  it('should keep id, code and demand when a plan awaiting approval is revised', () => {
    const root = buildTask()
    const revision = buildTask({ title: 'Filtro de distância só na API', acceptanceCriteria: ['Só a API muda'] })
    root.revise(revision)
    expect(root).toMatchObject({ code: 'ORB-001', demandId: root.id, title: 'Filtro de distância só na API', acceptanceCriteria: ['Só a API muda'] })
    expect(root.version).toBe(2)
  })

  it('should refuse to revise a plan that already left the approval', () => {
    const root = buildTask({ status: Status.TODO })
    expect(() => root.revise(buildTask())).toThrow(/awaiting approval/)
  })

  it('should take a superseded task out of the demand as a canceled record of its own', () => {
    const root = buildTask()
    const child = buildTask({ code: 'ORB-002', demandId: root.id })
    child.structure(root.id, [root.id])
    child.supersede()
    expect(child).toMatchObject({ status: Status.CANCELED, demandId: child.id, parentTaskId: undefined, dependsOnTaskIds: [] })
    expect(() => root.supersede()).toThrow(/revised, not superseded/)
  })

  it('should add withdrawn repositories without touching the rest of the approved operation', () => {
    const task = buildTask()
    const approval = { digest: 'digest', owner: 'owner', at: '2026-12-22' }
    task.setOperation({ category: Operation.Development, fingerprint: 'f', sensitive: false, specific: false, fetch: false, approval })
    task.withdrawRepositories(['orbita-front'])
    task.withdrawRepositories(['orbita-front', 'orbita-docs'])
    expect(task.operation).toMatchObject({ approval, withdrawnRepositories: ['orbita-front', 'orbita-docs'] })
  })
})
