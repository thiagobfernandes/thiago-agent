import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import { Operation } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { PlannedTaskAgentEnum, PlannedTaskPriorityEnum, PlannedTaskTypeEnum, type PlannedTaskType } from '../../../agents/index.js'
import { ProjectEntity } from '../../domain/entities/project.entity.js'
import type { OperationalRecord } from '../../domain/entities/project-task.entity.js'
import { ProjectCategoryEnum } from '../../domain/enums/project-category.enum.js'
import { ProjectPriorityEnum } from '../../domain/enums/project-priority.enum.js'
import { ProjectStatusEnum } from '../../domain/enums/project-status.enum.js'
import { findEffectiveRepositories, findPlanContractViolations } from './plan-contract.validator.js'

const project = ProjectEntity.create({
  name: 'Orbita',
  slug: 'orbita',
  taskPrefix: 'ORB',
  account: AgentAccountEnum.WORK,
  category: ProjectCategoryEnum.PROFESSIONAL,
  status: ProjectStatusEnum.ACTIVE,
  priority: ProjectPriorityEnum.HIGH,
  availableAgents: [AgentRoleEnum.DEVELOPER],
  workspacePath: '/tmp/orbita',
  settings: { repositories: ['orbita-api', 'orbita-front'] },
  objectives: [],
})

const singleRepositoryProject = ProjectEntity.create({ ...project.toProps(), workspacePath: '/tmp/orbita-app', settings: {} })

const recordFor = (category: Operation, auditRepositories?: string[]): OperationalRecord => ({
  category,
  fingerprint: 'f',
  sensitive: false,
  specific: false,
  fetch: false,
  auditRepositories,
})

const task = (overrides: Partial<PlannedTaskType> = {}): PlannedTaskType => ({
  ref: 'a',
  title: 'Filtro de distância',
  objective: 'Filtrar por distância',
  description: 'Parâmetros opcionais',
  type: PlannedTaskTypeEnum.FEATURE,
  priority: PlannedTaskPriorityEnum.MEDIUM,
  assignedAgent: PlannedTaskAgentEnum.DEVELOPER,
  functionalRequirements: [],
  technicalRequirements: [],
  acceptanceCriteria: ['Sem parâmetros, a fixture devolve os mesmos registros'],
  checklist: ['Rodar os testes do relatório'],
  dependsOn: [],
  ...overrides,
})

describe('findPlanContractViolations', () => {
  it('should accept a specific development plan inside the project', () => {
    expect(findPlanContractViolations(project, recordFor(Operation.Development), [task()], { repositories: ['orbita-api'] })).toEqual([])
  })

  it('should refuse a repository outside the project or outside the requested audit', () => {
    expect(findPlanContractViolations(project, recordFor(Operation.Development), [task()], { repositories: ['outro'] })).toEqual([
      'repositório fora do escopo autorizado: outro',
    ])
    const audit = recordFor(Operation.Audit, ['orbita-api'])
    const research = task({ type: PlannedTaskTypeEnum.RESEARCH })
    expect(findPlanContractViolations(project, audit, [research], { repositories: ['orbita-front'] })).toEqual([
      'repositório fora do escopo autorizado: orbita-front',
    ])
  })

  it('should accept only the project own repository when the project declares no list', () => {
    const record = recordFor(Operation.Development)

    expect(findPlanContractViolations(singleRepositoryProject, record, [task()], { repositories: ['orbita-app'] })).toEqual([])
    expect(findPlanContractViolations(singleRepositoryProject, record, [task()], { repositories: ['outro'] })).toEqual([
      'repositório fora do escopo autorizado: outro',
    ])
    expect(findEffectiveRepositories(singleRepositoryProject, record, {})).toEqual(['orbita-app'])
  })

  it('should refuse write tasks in a read operation and non documentation tasks in a documentation one', () => {
    expect(findPlanContractViolations(project, recordFor(Operation.Review), [task()], {})).toEqual([
      'tarefa de escrita numa operação só de leitura: Filtro de distância',
    ])
    expect(findPlanContractViolations(project, recordFor(Operation.Documentation), [task()], {})).toEqual(['tarefa fora da documentação: Filtro de distância'])
  })

  it('should refuse a plan without a verifiable criterion or with an empty checklist', () => {
    const vague = task({ acceptanceCriteria: ['funcionar bem', 'ok'], checklist: [] })
    expect(findPlanContractViolations(project, recordFor(Operation.Development), [vague], {})).toEqual([
      'tarefa sem critério de aceite verificável: Filtro de distância',
      'checklist vazio',
    ])
  })
})

describe('findEffectiveRepositories', () => {
  it('should keep only declared repositories the request allows, falling back to all allowed ones', () => {
    expect(findEffectiveRepositories(project, recordFor(Operation.Development), { repositories: ['orbita-api', 'outro'] })).toEqual(['orbita-api'])
    expect(findEffectiveRepositories(project, recordFor(Operation.Development), {})).toEqual(['orbita-api', 'orbita-front'])
    expect(findEffectiveRepositories(project, recordFor(Operation.Audit, ['orbita-front']), { repositories: ['orbita-api'] })).toEqual(['orbita-front'])
  })
})
