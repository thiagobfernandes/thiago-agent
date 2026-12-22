import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import { OutboxMessageEntity, OutboxStatusEnum } from '../../../../shared/outbox/index.js'
import { ProjectEntity } from '../../domain/entities/project.entity.js'
import { ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'
import { ProjectCategoryEnum } from '../../domain/enums/project-category.enum.js'
import { ProjectPriorityEnum } from '../../domain/enums/project-priority.enum.js'
import { ProjectStatusEnum } from '../../domain/enums/project-status.enum.js'
import { ProjectTaskStatusEnum as Status } from '../../domain/enums/project-task-status.enum.js'
import { ProjectTaskTypeEnum } from '../../domain/enums/project-task-type.enum.js'
import { describeCardSync } from './card-sync-status.builder.js'

const buildProject = (withBoard: boolean) =>
  ProjectEntity.create({
    name: 'Orbita',
    slug: 'orbita',
    taskPrefix: 'ORB',
    account: AgentAccountEnum.WORK,
    category: ProjectCategoryEnum.PROFESSIONAL,
    status: ProjectStatusEnum.ACTIVE,
    priority: ProjectPriorityEnum.HIGH,
    availableAgents: [AgentRoleEnum.DEVELOPER],
    workspacePath: '/tmp/orbita',
    settings: { repositories: ['orbita-api'] },
    objectives: [],
    integrations: withBoard ? { trello: { boardId: 'board-1', listIds: {}, labelIds: {} } } : {},
  })

const buildTask = (status: Status) =>
  ProjectTaskEntity.create({
    projectId: 'project-1',
    code: 'ORB-001',
    title: 'Filtro de distância',
    type: ProjectTaskTypeEnum.FEATURE,
    priority: ProjectPriorityEnum.MEDIUM,
    functionalRequirements: [],
    technicalRequirements: [],
    acceptanceCriteria: ['Sem parâmetros, mesmo resultado'],
    assignedAgent: AgentRoleEnum.DEVELOPER,
    createdBy: 'project_manager',
    checklist: ['Rodar testes'],
    status,
  })

const deliveryWith = (status: OutboxStatusEnum) =>
  OutboxMessageEntity.restore({
    ...OutboxMessageEntity.create({ target: 'trello', operation: 'card-sync', idempotencyKey: 'k', payload: {} }).toProps(),
    status,
  })

describe('describeCardSync', () => {
  const project = buildProject(true)

  it('should report the board configuration before anything about the card', () => {
    expect(describeCardSync({ project, task: buildTask(Status.TODO), boardEnabled: false })).toBe('Trello desativado no NOUS')
    expect(describeCardSync({ project: buildProject(false), task: buildTask(Status.TODO), boardEnabled: true })).toBe('projeto sem quadro do Trello')
  })

  it('should never call a card created without the external id', () => {
    const task = buildTask(Status.TODO)
    expect(describeCardSync({ project, task, boardEnabled: true, delivery: deliveryWith(OutboxStatusEnum.PENDING) })).toBe('criação do cartão pendente')
    expect(describeCardSync({ project, task, boardEnabled: true, delivery: deliveryWith(OutboxStatusEnum.FAILED) })).toBe('a criação do cartão falhou')
    expect(describeCardSync({ project, task, boardEnabled: true, delivery: deliveryWith(OutboxStatusEnum.DONE) })).toBe('situação do cartão desconhecida')
    expect(describeCardSync({ project, task, boardEnabled: true })).toBe('situação do cartão desconhecida')
    expect(describeCardSync({ project, task: buildTask(Status.AWAITING_APPROVAL), boardEnabled: true })).toBe('o cartão só é criado depois da aprovação')
  })

  it('should separate an up to date card from one whose last update is pending or failed', () => {
    const task = buildTask(Status.IN_DEVELOPMENT)
    task.linkExternalReferences({ trello: { boardId: 'board-1', cardId: 'card-1', syncedVersion: task.version } })
    expect(describeCardSync({ project, task, boardEnabled: true })).toBe('cartão criado e atualizado')
    task.linkExternalReferences({ trello: { boardId: 'board-1', cardId: 'card-1', syncedVersion: task.version - 1 } })
    expect(describeCardSync({ project, task, boardEnabled: true })).toBe('cartão criado; atualização pendente')
    expect(describeCardSync({ project, task, boardEnabled: true, delivery: deliveryWith(OutboxStatusEnum.FAILED) })).toBe(
      'cartão criado; a última atualização falhou',
    )
  })
})
