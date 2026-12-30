import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import { Operation } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { PlannedTaskAgentEnum, PlannedTaskPriorityEnum, PlannedTaskTypeEnum } from '../../../agents/index.js'
import { ProjectEntity } from '../../domain/entities/project.entity.js'
import { ProjectCategoryEnum } from '../../domain/enums/project-category.enum.js'
import { ProjectPriorityEnum } from '../../domain/enums/project-priority.enum.js'
import { ProjectStatusEnum } from '../../domain/enums/project-status.enum.js'
import { buildPlan, describeTaskForOwner } from './project-plan.builder.js'
import { TaskManager } from './task-manager.service.js'

const project = ProjectEntity.create({
  name: 'Orbita',
  slug: 'orbita',
  taskPrefix: 'ORB',
  account: AgentAccountEnum.PERSONAL,
  category: ProjectCategoryEnum.PERSONAL,
  status: ProjectStatusEnum.ACTIVE,
  priority: ProjectPriorityEnum.HIGH,
  availableAgents: [AgentRoleEnum.DEVELOPER],
  workspacePath: '/tmp/orbita',
  settings: { repositories: ['orbita-api'] },
  objectives: [],
})

const plannedTask = {
  ref: 'a',
  title: 'Filtro de distância',
  objective: 'Filtrar o relatório pela distância percorrida',
  description: 'Filtro novo no relatório',
  type: PlannedTaskTypeEnum.FEATURE,
  priority: PlannedTaskPriorityEnum.MEDIUM,
  assignedAgent: PlannedTaskAgentEnum.DEVELOPER,
  functionalRequirements: ['Aceitar distância mínima'],
  technicalRequirements: ['Sem migração'],
  acceptanceCriteria: ['O relatório mostra só as viagens acima da distância'],
  checklist: [],
  dependsOn: [],
}

describe('TaskManager.classify', () => {
  it.each([
    ['Verifique a documentação e me diga quais os próximos passos', Operation.Audit],
    ['[ORB-008] verifique os próximos passos', Operation.Audit],
    ['Confira orbita-api e orbita-front', Operation.Audit],
    ['Planeje o login novo', Operation.Development],
    ['Verifique o filtro e ajuste o cálculo da distância', Operation.Development],
    ['Faz isso na Orbita, API e front', Operation.Development],
  ])('should classify "%s"', (request, operation) => {
    expect(TaskManager.classify(request)).toBe(operation)
  })

  it.each(['o login da orbita', 'aquela parada do relatório', 'orbita-api'])('should leave "%s" without an operation', (request) => {
    expect(TaskManager.classify(request)).toBeUndefined()
  })
})

describe('TaskManager.identify', () => {
  it('should treat an unclassified analysis request as a read-only audit', () => {
    expect(TaskManager.identify(project, 'Verifique a documentação e me diga quais os próximos passos').category).toBe(Operation.Audit)
  })

  it('should fall back to read-only when nothing says what to do', () => {
    expect(TaskManager.identify(project, 'o login da orbita')).toMatchObject({ category: Operation.Audit, auditRepositories: ['orbita-api'] })
  })

  it('should use the fallback the caller has evidence for', () => {
    expect(TaskManager.identify(project, 'Login', 'card-1', Operation.Development).category).toBe(Operation.Development)
  })
})

describe('TaskManager.policy', () => {
  const approve = (complexity?: 'low' | 'medium' | 'high') => {
    const [task] = buildPlan(project, [plannedTask], [1], 'project_manager')
    task.setOperation({ ...TaskManager.identify(project, 'Implemente o filtro de distância'), complexity })
    TaskManager.authorize(project, task, 'owner')
    return task
  }

  it('should use the complexity chosen in the plan instead of the operation default', () => {
    expect(TaskManager.policy(project, approve('medium'))).toMatchObject({ complexity: 'medium', complexitySource: 'plan' })
  })

  it('should fall back to the operation complexity when the plan did not choose one', () => {
    expect(TaskManager.policy(project, approve())).toMatchObject({ complexity: 'high', complexitySource: 'operation' })
  })

  it('should mark the external effect asked explicitly, apart from the complexity', () => {
    const [task] = buildPlan(project, [plannedTask], [1], 'project_manager')
    task.setOperation({ ...TaskManager.identify(project, 'Implemente o filtro e publique em produção'), complexity: 'low' })
    TaskManager.authorize(project, task, 'owner')
    expect(TaskManager.policy(project, task)).toMatchObject({ complexity: 'low', externalEffect: true })
    expect(TaskManager.policy(project, approve('low')).externalEffect).toBe(false)
  })

  it.each([
    [PlannedTaskTypeEnum.INFRASTRUCTURE, Operation.Infrastructure],
    [PlannedTaskTypeEnum.FEATURE, Operation.Development],
    [PlannedTaskTypeEnum.IMPROVEMENT, Operation.Management],
  ])('should run an approved management demand by the type of its task: %s', (type, operation) => {
    const [task] = buildPlan(project, [{ ...plannedTask, type }], [1], 'project_manager')
    task.setOperation(TaskManager.identify(project, 'Junte os ramos, dê um push e crie as próximas tarefas'))
    TaskManager.authorize(project, task, 'owner')
    expect(task.operation?.category).toBe(Operation.Management)
    expect(TaskManager.policy(project, task)).toMatchObject({ operation, approved: true })
  })

  it('should keep a card-only demand on the board', () => {
    expect(TaskManager.resolveCategory({ category: Operation.Management, cardOnly: true }, ['feature'])).toBe(Operation.Management)
  })

  it('should block an approved operation whose category an older version serialized', () => {
    const [task] = buildPlan(project, [plannedTask], [1], 'project_manager')
    task.setOperation({ ...TaskManager.identify(project, 'Implemente o filtro'), category: 'feature' as Operation })
    TaskManager.authorize(project, task, 'owner')
    expect(() => TaskManager.policy(project, task)).toThrow('Categoria fora do fluxo de execução')
  })

  it('should block an audit of a repository outside the project', () => {
    const [task] = buildPlan(project, [plannedTask], [1], 'project_manager')
    task.setOperation({ ...TaskManager.identify(project, 'Verifique a api'), auditRepositories: ['outro-repo'] })
    TaskManager.authorize(project, task, 'owner')
    expect(() => TaskManager.policy(project, task)).toThrow('Repositório fora do projeto')
  })

  it('should invalidate the approval when the complexity changes after it', () => {
    const task = approve('low')
    task.setOperation({ ...task.operation!, complexity: 'high' })
    expect(() => TaskManager.policy(project, task)).toThrow('Escopo sem aprovação válida')
  })
})

describe('describeTaskForOwner', () => {
  it('should leave internal fields out of the owner message', () => {
    const demand = buildPlan(project, [plannedTask], [1], 'project_manager')
    const text = describeTaskForOwner(demand[0], demand)

    expect(text).toContain('*ORB-001 · Filtro de distância*')
    expect(text).toContain('• Aceitar distância mínima')
    expect(text).toContain('Pronto quando: O relatório mostra só as viagens acima da distância')
    expect(text).not.toMatch(/medium|developer/)
  })
})
