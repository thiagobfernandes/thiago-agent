import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import { Operation } from '../../../../shared/agent-kit/domain/operation-policy.js'
import type { PlannedTaskType } from '../../../agents/index.js'
import { ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'
import type { ProjectEntity } from '../../domain/entities/project.entity.js'
import { ProjectPriorityEnum } from '../../domain/enums/project-priority.enum.js'
import { ProjectTaskTypeEnum } from '../../domain/enums/project-task-type.enum.js'
import { ProjectTaskStatusEnum } from '../../domain/enums/project-task-status.enum.js'

export const MAX_PLAN_TASKS = 6

export function validatePlan(project: ProjectEntity, plans: PlannedTaskType[], maxTasks = MAX_PLAN_TASKS): boolean {
  const refs = new Set(plans.map((t) => t.ref))
  if (!plans.length || plans.length > maxTasks || plans.length !== refs.size) return false
  const resolved = new Set<string>()
  for (const [index, t] of plans.entries()) {
    if (
      (t.dueAt !== undefined && !z.iso.datetime({ offset: true }).safeParse(t.dueAt).success) ||
      !t.ref.trim() ||
      !t.title.trim() ||
      !t.acceptanceCriteria.some((c) => c.trim()) ||
      !project.availableAgents.includes(z.enum(AgentRoleEnum).parse(t.assignedAgent))
    )
      return false
    if (t.parentRef !== undefined && (!index || t.parentRef !== plans[0].ref)) return false
  }
  for (let pass = 0; pass < plans.length; pass++) {
    for (const task of plans) if (task.dependsOn.every((ref) => resolved.has(ref))) resolved.add(task.ref)
  }
  return resolved.size === plans.length
}

// rootId: revisão de uma demanda existente, que mantém o id da tarefa principal (e com ele o código e o cartão).
export function buildPlan(
  project: ProjectEntity,
  plans: PlannedTaskType[],
  numbers: number[],
  createdBy: string,
  rootId?: string,
  maxTasks = MAX_PLAN_TASKS,
): ProjectTaskEntity[] {
  if (!validatePlan(project, plans, maxTasks) || plans.length !== numbers.length) throw new Error('Plano inválido')
  const ids = new Map(plans.map((t, index) => [t.ref, index === 0 && rootId ? rootId : randomUUID()]))
  return plans.map((plan, i) => {
    const task = ProjectTaskEntity.create({
      id: ids.get(plan.ref),
      demandId: ids.get(plans[0].ref),
      projectId: project.id,
      createdBy,
      code: project.taskPrefix + '-' + String(numbers[i]).padStart(3, '0'),
      title: plan.title,
      dueAt: plan.dueAt,
      objective: plan.objective,
      description: plan.description,
      type: z.enum(ProjectTaskTypeEnum).parse(plan.type),
      priority: z.enum(ProjectPriorityEnum).parse(plan.priority),
      assignedAgent: z.enum(AgentRoleEnum).parse(plan.assignedAgent),
      functionalRequirements: plan.functionalRequirements,
      technicalRequirements: plan.technicalRequirements,
      acceptanceCriteria: plan.acceptanceCriteria,
      checklist: plan.checklist,
      status: ProjectTaskStatusEnum.AWAITING_APPROVAL,
    })
    task.structure(
      plan.parentRef ? ids.get(plan.parentRef) : undefined,
      plan.dependsOn.map((ref) => ids.get(ref)!),
    )
    return task
  })
}

export function describeTask(task: ProjectTaskEntity, demand: ProjectTaskEntity[]): string {
  const dependencies = demand.filter((t) => task.dependsOnTaskIds.includes(t.id)).map((t) => t.code)
  return [
    task.code + ' — ' + task.title + ' (' + task.priority + ', ' + task.assignedAgent + ')',
    task.dueAt ? 'Prazo — ' + task.dueAt : '',
    task.objective,
    task.description?.trim() === task.objective?.trim() ? '' : task.description,
    ...task.functionalRequirements,
    ...task.technicalRequirements,
    ...task.checklist.map((item) => '☐ ' + item.text),
    'Aceite — ' + task.acceptanceCriteria.join(' · '),
    dependencies.length ? 'Depende de ' + dependencies.join(', ') : '',
  ]
    .filter(Boolean)
    .join('\n')
}

const OWNER_REQUIREMENTS_LIMIT = 5

// Versão para o dono ler no WhatsApp: sem prioridade, responsável e outros campos internos.
export function describeTaskForOwner(task: ProjectTaskEntity, demand: ProjectTaskEntity[]): string {
  const dependencies = demand.filter((t) => task.dependsOnTaskIds.includes(t.id)).map((t) => t.code)
  const requirements = [...task.functionalRequirements, ...task.technicalRequirements].slice(0, OWNER_REQUIREMENTS_LIMIT)
  return [
    '*' + task.code + ' · ' + task.title + '*',
    task.objective?.trim() === task.title.trim() ? '' : task.objective,
    ...requirements.map((requirement) => '• ' + requirement),
    task.acceptanceCriteria.length ? 'Pronto quando: ' + task.acceptanceCriteria.join('; ') : '',
    task.dueAt ? 'Prazo: ' + task.dueAt : '',
    dependencies.length ? 'Depois de ' + dependencies.join(', ') : '',
  ]
    .filter(Boolean)
    .join('\n')
}

const OPERATION_DESCRIPTIONS: Partial<Record<Operation, string>> = {
  [Operation.Audit]: 'Só leitura: analiso e te conto, sem alterar nada.',
  [Operation.Review]: 'Só leitura: reviso e te conto, sem alterar nada.',
  [Operation.Documentation]: 'Altera só a documentação.',
  [Operation.Development]: 'Altera o código dos repositórios.',
  [Operation.Infrastructure]: 'Altera infraestrutura.',
  [Operation.Management]: 'Mexe só no quadro do projeto.',
  [Operation.Prospecting]: 'Pesquisa pública, sem alterar repositórios.',
  [Operation.Validation]: 'Testa e valida: roda comandos e grava só o relatório, sem alterar o código.',
  [Operation.VisualAsset]: 'Gera a imagem no Codex seguindo a marca do projeto e te manda aqui, sem alterar o código nem publicar.',
}

// O dono aprova sabendo se vai haver escrita: a categoria decide as ferramentas na execução.
export function describeOperationForOwner(category: Operation): string {
  return OPERATION_DESCRIPTIONS[category] ?? 'Só leitura.'
}
