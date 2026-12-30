import { containsWord, normalizeForMatch } from './project-snapshot.builder.js'
import { createHash } from 'node:crypto'
import { AgentAccountEnum } from '../../../../shared/agent-kit/domain/agent-account.enum.js'
import { classifyRequest, policies, requiresSpecificApproval, Operation, type ExecutionPolicy } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { PlannedTaskAgentEnum, PlannedTaskPriorityEnum, PlannedTaskTypeEnum, type PlannedTaskType } from '../../../agents/index.js'
import type { ProjectEntity } from '../../domain/entities/project.entity.js'
import type { OperationalRecord, ProjectTaskEntity } from '../../domain/entities/project-task.entity.js'
import { ProjectCategoryEnum } from '../../domain/enums/project-category.enum.js'

const ANALYSIS_REQUEST = /\b(?:verifiqu|verific|confir|analis|olh[ae]|vej[ae]|investig|levant|cheq|chec|avali|entend|diagnostiq|mapei|explor)\w*\b/
// Verbos que pedem mudança. "Planeje" entra: planejar uma funcionalidade é planejar a alteração, e nada roda antes da aprovação.
const CHANGE_REQUEST =
  /\b(?:planej|implement|cri[ae]|fa[cç]a\b|fazer|faz isso|adicion|acrescent|ajust|mud[ae]|troqu|troc[ae]|remov|inclu[ai]|atualiz|refator|corrij|corrig|consert|desenvolv|mont[ae]|constru|migr|escrev|configur|instal)\w*/

// Tarefas que mexem em código ou no repositório. "Melhoria" fica de fora: é o tipo do plano local de gestão.
const EXECUTION_TASK_TYPES: ReadonlySet<string> = new Set(['feature', 'bug', 'refactoring', 'infrastructure', 'technical_debt', 'testing'])

const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

export class TaskManager {
  static sensitive(project: ProjectEntity) {
    return project.category === ProjectCategoryEnum.PROFESSIONAL || project.settings.confidential === true
  }

  // Sem categoria reconhecida devolve undefined: quem chama pergunta ou bloqueia. Antes caía em desenvolvimento,
  // a operação mais permissiva, e "verifique os próximos passos" ganhava escrita. Pedido de mudança vence o de análise.
  static classify(request: string): Operation | undefined {
    const classified = classifyRequest(request)
    if (policies[classified].card) return classified
    const normalized = normalizeForMatch(request)
    if (CHANGE_REQUEST.test(normalized)) return Operation.Development
    if (ANALYSIS_REQUEST.test(normalized)) return Operation.Audit
    return undefined
  }

  // Sem categoria, só leitura (o menor privilégio). Quem tem outra evidência diz qual: a importação explícita de um cartão
  // do Backlog pelo dono é pedido de trabalho, e o plano mostra que vai alterar código antes da aprovação.
  static identify(project: ProjectEntity, request: string, cardId?: string, fallback: Operation = Operation.Audit): OperationalRecord {
    const category = this.classify(request) ?? fallback
    const named = project.repositories.filter((repo) => containsWord(normalizeForMatch(request), normalizeForMatch(repo)))
    const auditRepositories = category === Operation.Audit ? (named.length ? named : project.repositories) : []
    const cardOnly =
      category === Operation.Management &&
      /^(?:crie|criar|abra|registre|adicione) (?:um |uma |o |a )?(?:card|cartao)\b/.test(normalizeForMatch(request)) &&
      !requiresSpecificApproval(request)
    return {
      category,
      cardOnly,
      auditRepositories,
      fingerprint: digest([project.id, cardId, normalizeForFingerprint(request)]),
      sensitive: this.sensitive(project),
      specific: requiresSpecificApproval(request),
      fetch: category === Operation.Audit && /\bgit fetch\b/i.test(request) && !/\b(?:sem|nao|não|evite)\b[^.\n]*\bfetch\b/i.test(request),
    }
  }

  // O pedido é classificado por palavras, e "crie as tarefas" ou "dê push" cai em gestão, que não tem acesso ao código nem ao
  // Hermes. Quando o plano traz trabalho de código, valem os tipos das tarefas, que o dono vê e que entram na assinatura.
  static resolveCategory({ category, cardOnly }: Pick<OperationalRecord, 'category' | 'cardOnly'>, taskTypes: readonly string[]): Operation {
    if (category !== Operation.Management || cardOnly || !taskTypes.some((taskType) => EXECUTION_TASK_TYPES.has(taskType))) return category
    return taskTypes.includes('infrastructure') ? Operation.Infrastructure : Operation.Development
  }

  static duplicate(tasks: ProjectTaskEntity[], record: OperationalRecord) {
    return tasks.find(
      (t) => t.isDemandRoot && t.operation?.fingerprint === record.fingerprint && tasks.some((other) => other.demandId === t.id && !other.isClosed),
    )
  }

  // Não entrega a solicitação privada ao modelo pessoal durante o planejamento.
  static localPlan(request: string, record: OperationalRecord): PlannedTaskType {
    const titles: Partial<Record<Operation, string>> = {
      [Operation.Audit]: 'Auditoria de repositórios',
      [Operation.Review]: 'Revisão técnica',
      [Operation.Documentation]: 'Documentação',
      [Operation.Development]: 'Desenvolvimento',
      [Operation.Infrastructure]: 'Infraestrutura',
      [Operation.Management]: 'Gestão do projeto',
      [Operation.Prospecting]: 'Prospecção comercial',
      [Operation.Validation]: 'Validação',
      [Operation.VisualAsset]: 'Peça visual',
    }
    return {
      ref: 'principal',
      title: buildLocalPlanTitle(request) || (titles[record.category] ?? 'Demanda operacional'),
      objective: request.trim(),
      description: request,
      type:
        policies[record.category]?.access === 'read'
          ? PlannedTaskTypeEnum.RESEARCH
          : record.category === Operation.Documentation
            ? PlannedTaskTypeEnum.DOCUMENTATION
            : record.category === Operation.Validation
              ? PlannedTaskTypeEnum.TESTING
              : PlannedTaskTypeEnum.IMPROVEMENT,
      priority: PlannedTaskPriorityEnum.MEDIUM,
      assignedAgent: PlannedTaskAgentEnum.DEVELOPER,
      functionalRequirements: [],
      technicalRequirements: [],
      acceptanceCriteria: ['Apresentar evidências do escopo solicitado e apontar pendências.'],
      checklist: ['Conferir o resultado e registrar evidências'],
      dependsOn: [],
    }
  }

  private static scope(project: ProjectEntity, t: ProjectTaskEntity, op: OperationalRecord) {
    const props = t.toProps()
    return digest([
      project.id,
      project.slug,
      project.category,
      project.account,
      project.workspacePath,
      project.knowledgeContext,
      project.repositories,
      [...project.availableAgents].sort(),
      this.sensitive(project),
      project.integrations.tbfernandes?.projectId,
      t.id,
      t.code,
      t.demandId,
      props.parentTaskId,
      t.dependsOnTaskIds,
      t.assignedAgent,
      t.type,
      t.priority,
      t.dueAt ? Date.parse(t.dueAt) : null,
      t.title,
      t.description,
      t.objective,
      t.functionalRequirements,
      t.technicalRequirements,
      t.checklist.map((i) => i.text),
      t.acceptanceCriteria,
      op.category,
      op.fingerprint,
      op.specific,
      op.sensitive,
      op.fetch,
      op.auditRepositories,
      op.cardOnly,
      ...(op.complexity ? [op.complexity] : []),
    ])
  }

  static authorize(project: ProjectEntity, task: ProjectTaskEntity, owner: string) {
    const op = task.operation ?? this.identify(project, [task.title, task.description].join('\n'))
    if (!owner.trim() || task.projectId !== project.id || !project.isActive || !task.assignedAgent || !project.availableAgents.includes(task.assignedAgent))
      throw Error('Aprovação fora do projeto')
    task.setOperation({
      ...op,
      approval: {
        digest: this.scope(project, task, op),
        owner: digest(owner),
        at: new Date().toISOString(),
        boardId: project.integrations.trello?.boardId,
        cardId: task.externalReferences.trello?.cardId,
      },
    })
  }

  static policy(project: ProjectEntity, task: ProjectTaskEntity): ExecutionPolicy {
    const op = task.operation
    const a = op?.approval
    if (
      !a ||
      !op ||
      !project.isActive ||
      project.id !== task.projectId ||
      a.digest !== this.scope(project, task, op) ||
      (a.boardId && a.boardId !== project.integrations.trello?.boardId) ||
      (a.cardId && a.cardId !== task.externalReferences.trello?.cardId)
    )
      throw Error('Escopo sem aprovação válida')
    const professional = project.category === ProjectCategoryEnum.PROFESSIONAL
    if (professional !== (project.account === AgentAccountEnum.WORK)) throw Error('Conta incompatível com a categoria do projeto')
    // Demanda aprovada antes da correção (30/12/2026) guarda gestão: a assinatura continua conferida acima, com a categoria original.
    const operation = this.resolveCategory(op, [task.type])
    const rules = policies[operation]
    if (!rules?.card) throw Error('Categoria fora do fluxo de execução')
    if (op.auditRepositories?.some((repository) => !project.repositories.includes(repository))) throw Error('Repositório fora do projeto')
    return {
      operation,
      cardOnly: op.cardOnly,
      approved: true,
      professional,
      confidential: this.sensitive(project),
      slug: project.slug,
      repositories: project.repositories,
      auditRepositories: op.auditRepositories,
      withdrawnRepositories: op.withdrawnRepositories,
      // Tarefa sem complexidade do plano (anterior ao contrato do RM-009) fica no padrão conservador da operação.
      complexity: op.complexity ?? rules.complexity,
      complexitySource: op.complexity ? 'plan' : 'operation',
      externalEffect: op.specific,
      fetch: op.fetch,
    }
  }
}

const LOCAL_PLAN_TITLE_LIMIT = 120

// Primeira frase do pedido do dono, sem o chamado ao Atlas, para o cartão dizer do que se trata.
function buildLocalPlanTitle(request: string): string {
  const firstSentence =
    request
      .replace(/^@?atlas[,:\s]+/i, '')
      .split(/(?<=[.!?])\s|\n/)[0]
      ?.trim() ?? ''
  if (firstSentence.length <= LOCAL_PLAN_TITLE_LIMIT) return firstSentence
  return firstSentence.slice(0, LOCAL_PLAN_TITLE_LIMIT - 1).trimEnd() + '…'
}

// Pedido repetido com outra pontuação, acento ou caixa é o mesmo pedido.
function normalizeForFingerprint(request: string): string {
  return normalizeForMatch(request)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}
