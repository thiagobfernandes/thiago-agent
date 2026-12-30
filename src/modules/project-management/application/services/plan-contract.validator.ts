import { basename } from 'node:path'
import { Operation, policies } from '../../../../shared/agent-kit/domain/operation-policy.js'
import type { PlannedTaskType } from '../../../agents/index.js'
import type { ProjectEntity } from '../../domain/entities/project.entity.js'
import type { OperationalRecord } from '../../domain/entities/project-task.entity.js'

// Campos do plano que valem para a demanda inteira (anexo B do roadmap). O backend completa conta, código, revisão e
// orçamento; o modelo não concede nada por eles.
export type PlanContractType = {
  summary?: string
  why?: string
  impact?: string
  repositories?: string[]
  outOfScope?: string[]
  assumptions?: string[]
  risks?: string[]
  complexity?: 'low' | 'medium' | 'high'
  complexityReason?: string
  estimatedCostUsd?: number | null
}

const WRITE_TASK_TYPES = new Set(['feature', 'bug', 'refactoring', 'infrastructure', 'technical_debt', 'improvement', 'testing'])
const DOCS_TASK_TYPES = new Set(['documentation', 'research'])
const VALIDATION_TASK_TYPES = new Set(['testing', 'research'])
const MIN_CRITERION_LENGTH = 12
const GENERIC_CRITERION = /^(?:funcionar|funciona|funcionando|ok|testar|testado|feito|pronto|concluir|entregar)(?: bem| corretamente)?\.?$/i

// Causas objetivas para recusar o plano antes de virar demanda. Vazio = plano aceito.
export function findPlanContractViolations(
  project: ProjectEntity,
  record: OperationalRecord,
  proposals: PlannedTaskType[],
  contract: PlanContractType,
): string[] {
  return [
    ...findForeignRepositories(project, record, contract.repositories ?? []),
    ...findIncompatibleTasks(record, proposals),
    ...findUnverifiableTasks(proposals),
    ...(proposals.some((proposal) => proposal.checklist.some((item) => item.trim())) ? [] : ['checklist vazio']),
  ]
}

// Repositórios efetivos: os que o plano declarou e o projeto tem; numa auditoria, só os que o pedido autorizou.
export function findEffectiveRepositories(project: ProjectEntity, record: OperationalRecord, contract: PlanContractType): string[] {
  const allowed = findAllowedRepositories(project, record)
  const declared = (contract.repositories ?? []).filter((repository) => allowed.includes(repository))
  return declared.length ? declared : allowed
}

// Projeto sem lista é de um repositório só: vale o dele, senão todo plano que leu o código seria recusado. Fica aqui, e não
// em ProjectEntity.repositories, porque aquela lista entra na assinatura das aprovações já dadas.
function findAllowedRepositories(project: ProjectEntity, record: OperationalRecord): string[] {
  if (record.auditRepositories?.length) return record.auditRepositories
  if (project.repositories.length) return project.repositories
  return [...new Set([...(project.workspacePath ? [basename(project.workspacePath)] : []), ...project.hostRepositories])]
}

function findForeignRepositories(project: ProjectEntity, record: OperationalRecord, repositories: string[]): string[] {
  const allowed = findAllowedRepositories(project, record)
  return repositories.filter((repository) => !allowed.includes(repository)).map((repository) => 'repositório fora do escopo autorizado: ' + repository)
}

function findIncompatibleTasks(record: OperationalRecord, proposals: PlannedTaskType[]): string[] {
  // A peça visual não grava no repositório, qualquer que seja o tipo que o Atlas deu à tarefa.
  if (record.category === Operation.VisualAsset) return []
  const access = policies[record.category]?.access
  if (access === 'read')
    return proposals
      .filter((proposal) => WRITE_TASK_TYPES.has(proposal.type))
      .map((proposal) => 'tarefa de escrita numa operação só de leitura: ' + proposal.title)
  if (access === 'test')
    return proposals.filter((proposal) => !VALIDATION_TASK_TYPES.has(proposal.type)).map((proposal) => 'tarefa fora da validação: ' + proposal.title)
  if (access === 'docs')
    return proposals.filter((proposal) => !DOCS_TASK_TYPES.has(proposal.type)).map((proposal) => 'tarefa fora da documentação: ' + proposal.title)
  return []
}

function findUnverifiableTasks(proposals: PlannedTaskType[]): string[] {
  return proposals
    .filter((proposal) => !proposal.acceptanceCriteria.some((criterion) => isVerifiableCriterion(criterion)))
    .map((proposal) => 'tarefa sem critério de aceite verificável: ' + proposal.title)
}

function isVerifiableCriterion(criterion: string): boolean {
  const text = criterion.trim()
  return text.length >= MIN_CRITERION_LENGTH && !GENERIC_CRITERION.test(text)
}
