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

describe('TaskManager.identify', () => {
  it('should treat an unclassified analysis request as a read-only audit', () => {
    expect(TaskManager.identify(project, 'Verifique a documentação e me diga quais os próximos passos').category).toBe(Operation.Audit)
  })

  it('should keep development when the conversation said it is development', () => {
    expect(TaskManager.identify(project, 'Verifique a documentação e me diga quais os próximos passos', undefined, true).category).toBe(Operation.Development)
  })

  it('should keep development for an unclassified request that is not an analysis', () => {
    expect(TaskManager.identify(project, 'Planeje o login novo').category).toBe(Operation.Development)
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
    expect(TaskManager.policy(project, approve('medium')).complexity).toBe('medium')
  })

  it('should fall back to the operation complexity when the plan did not choose one', () => {
    expect(TaskManager.policy(project, approve()).complexity).toBe('high')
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
