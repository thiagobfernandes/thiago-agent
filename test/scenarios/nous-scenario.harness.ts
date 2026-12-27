import { AsyncLocalStorage } from 'node:async_hooks'
import { HandleConversationMessageUseCase, ConversationChannelEnum } from '../../src/modules/conversations/index.js'
import { ConversationEntity } from '../../src/modules/conversations/domain/entities/conversation.entity.js'
import { ConversationMessageEntity } from '../../src/modules/conversations/domain/entities/conversation-message.entity.js'
import { ConversationOrmEntity } from '../../src/modules/conversations/infrastructure/persistence/conversation.orm-entity.js'
import { AgentAccountEnum } from '../../src/shared/agent-kit/domain/agent-account.enum.js'
import { AgentRoleEnum } from '../../src/shared/agent-kit/domain/agent-role.enum.js'
import { CorrelationContext } from '../../src/shared/observability/context/correlation-context.js'
import { ConversationMessageRoleEnum } from '../../src/modules/conversations/domain/enums/conversation-message-role.enum.js'
import { HumanDecisionService } from '../../src/modules/project-management/application/services/human-decision.service.js'
import { ProjectExecutionStageEnum } from '../../src/modules/project-management/domain/enums/project-execution-stage.enum.js'
import { HumanDecisionInMemoryRepository } from '../../src/modules/project-management/infrastructure/persistence/human-decision.in-memory.repository.js'
import { TaskStatusEnum } from '../../src/modules/tasks/index.js'
import { ConversationSummaryService } from '../../src/modules/conversations/application/services/conversation-summary.service.js'
import { MemoryControlService } from '../../src/modules/conversations/application/services/memory-control.service.js'
import { ProjectMemoryService } from '../../src/modules/conversations/application/services/project-memory.service.js'
import type { ConversationSummaryMarkerType } from '../../src/modules/conversations/domain/types/conversation-summary.type.js'
import { ConversationSummaryInMemoryRepository } from '../../src/modules/conversations/infrastructure/persistence/conversation-summary.in-memory.repository.js'
import { MemoryTombstoneInMemoryRepository } from '../../src/modules/conversations/infrastructure/persistence/memory-tombstone.in-memory.repository.js'
import { MemoryFactInMemoryRepository } from '../../src/modules/conversations/infrastructure/persistence/memory-fact.in-memory.repository.js'
import { UserDirectiveService } from '../../src/modules/conversations/application/services/user-directive.service.js'
import { UserDirectiveInMemoryRepository } from '../../src/modules/conversations/infrastructure/persistence/user-directive.in-memory.repository.js'
import { InboundEventService } from '../../src/modules/conversations/application/services/inbound-event.service.js'
import { PlanRevisionInMemoryRepository } from '../../src/modules/project-management/infrastructure/persistence/plan-revision.in-memory.repository.js'
import { ConfirmReplySentUseCase } from '../../src/modules/conversations/application/use-cases/confirm-reply-sent.use-case.js'
import type { HandleConversationMessageDTO } from '../../src/modules/conversations/application/dtos/handle-conversation-message.dto.js'
import { InboundEventInMemoryRepository } from '../../src/modules/conversations/infrastructure/persistence/inbound-event.in-memory.repository.js'
import type { ContextProjectType } from '../../src/shared/agent-kit/application/services/account-router.js'
import { AgentMentionSubscriptionService } from '../../src/modules/agent-communication/index.js'
import {
  ConversationActionEnum,
  ConversationIntentEnum,
  PlannedTaskAgentEnum,
  PlannedTaskPriorityEnum,
  PlannedTaskTypeEnum,
  ProjectIntentEnum,
} from '../../src/modules/agents/index.js'
import type {
  ConversationDecisionType,
  ConversationalInputType,
  ConversationSummarizerInputType,
  PlannedTaskType,
  ConversationIntentOutputType,
} from '../../src/modules/agents/index.js'
import { ProjectEntity } from '../../src/modules/project-management/domain/entities/project.entity.js'
import type { ProjectTaskEntity } from '../../src/modules/project-management/domain/entities/project-task.entity.js'
import type { TaskActivityEntity } from '../../src/modules/project-management/domain/entities/task-activity.entity.js'
import { ProjectCategoryEnum } from '../../src/modules/project-management/domain/enums/project-category.enum.js'
import { ProjectPriorityEnum } from '../../src/modules/project-management/domain/enums/project-priority.enum.js'
import { ProjectStatusEnum } from '../../src/modules/project-management/domain/enums/project-status.enum.js'
import { TaskActivityTypeEnum } from '../../src/modules/project-management/domain/enums/task-activity-type.enum.js'
import { OutboxStatusEnum } from '../../src/shared/outbox/index.js'
import { resolveConversationDecision } from '../../src/modules/agents/conversational/conversation-decision.resolver.js'
import { InMemoryProjectBoardAdapter } from '../../src/modules/project-management/infrastructure/trello/in-memory-project-board.adapter.js'
import { AtlasService } from '../../src/modules/project-management/application/services/atlas.service.js'
import type { OperationalQueryService } from '../../src/modules/conversations/application/services/operational-query.service.js'
import type { TechnicalDebateService } from '../../src/modules/conversations/application/services/technical-debate.service.js'
import { McpGateway } from '../../src/modules/project-management/application/services/mcp-gateway.service.js'
import { ProjectExecutionService } from '../../src/modules/project-management/application/services/project-execution.service.js'
import { ProjectResolver } from '../../src/modules/project-management/application/services/project-resolver.service.js'
import { ProjectTaskTrackerService } from '../../src/modules/project-management/application/services/project-task-tracker.service.js'

// Cenários sintéticos do roadmap (anexo A). Tudo em memória: sem rede, sem banco, sem modelo.
// O James é roteirizado: cada cenário diz o que o modelo decidiria, e o harness mede o que o backend faz com isso.

// Imita o SELECT ... FOR UPDATE do lockDemand: o lock da demanda fica preso até o fim da transação (unit.run) que o pegou.
class DemandRowLocks {
  private readonly heldBy = new Map<string, Promise<void>>()
  private readonly transactionContext = new AsyncLocalStorage<{ held: Set<string>; releases: (() => void)[] }>()

  async transaction<T>(work: () => Promise<T>): Promise<T> {
    if (this.transactionContext.getStore()) return work()
    const context = { held: new Set<string>(), releases: [] as (() => void)[] }
    try {
      return await this.transactionContext.run(context, work)
    } finally {
      context.releases.forEach((release) => release())
    }
  }

  async acquire(demandId: string): Promise<void> {
    const context = this.transactionContext.getStore()
    if (!context || context.held.has(demandId)) return
    while (this.heldBy.has(demandId)) await this.heldBy.get(demandId)
    let release!: () => void
    this.heldBy.set(demandId, new Promise<void>((resolve) => (release = resolve)))
    context.held.add(demandId)
    context.releases.push(() => {
      this.heldBy.delete(demandId)
      release()
    })
  }
}

export const ISOLATION_MARKERS = { orbita: 'MARCADOR-ORBITA-7781', nimbus: 'MARCADOR-NIMBUS-4410', caderno: 'MARCADOR-CADERNO-0093' } as const

type ProjectSeedType = { name: string; slug: string; prefix: string; professional: boolean; repositories: string[] }

const PROJECT_SEEDS: ProjectSeedType[] = [
  { name: 'Orbita', slug: 'orbita', prefix: 'ORB', professional: true, repositories: ['orbita-api', 'orbita-front', 'orbita-docs'] },
  { name: 'Nimbus', slug: 'nimbus', prefix: 'NIM', professional: true, repositories: ['nimbus-api'] },
  { name: 'Caderno', slug: 'caderno', prefix: 'CAD', professional: false, repositories: ['caderno-app'] },
]

export function buildPlannedTask(overrides: Partial<PlannedTaskType> = {}): PlannedTaskType {
  return {
    ref: 'a',
    title: 'Filtro de distância no relatório',
    objective: 'Filtrar o relatório por intervalo de distância sem mudar a consulta sem filtro',
    description: 'Parâmetros opcionais de distância mínima e máxima na API',
    type: PlannedTaskTypeEnum.FEATURE,
    priority: PlannedTaskPriorityEnum.MEDIUM,
    assignedAgent: PlannedTaskAgentEnum.DEVELOPER,
    functionalRequirements: ['Aceitar distância mínima e máxima'],
    technicalRequirements: ['Sem migração'],
    acceptanceCriteria: ['Sem parâmetros, a fixture devolve os mesmos registros'],
    checklist: ['Rodar os testes do relatório'],
    dependsOn: [],
    ...overrides,
  }
}

export type JamesScriptType = (input: ConversationalInputType) => Partial<ConversationDecisionType>

// Atalhos para o que o James decidiria em cada tipo de mensagem.
export const james = {
  reply:
    (reply = 'Beleza.'): JamesScriptType =>
    () => ({ action: ConversationActionEnum.REPLY, reply }),
  plan:
    (projectSlug: string): JamesScriptType =>
    () => ({
      action: ConversationActionEnum.PROJECT,
      reply: 'Vou passar pro Atlas.',
      projectIntent: ProjectIntentEnum.PLAN,
      projectSlug,
    }),
  query:
    (projectSlug: string): JamesScriptType =>
    () => ({
      action: ConversationActionEnum.PROJECT,
      reply: 'Vou ver com o Atlas.',
      projectIntent: ProjectIntentEnum.QUERY,
      projectSlug,
    }),
  // Saída no contrato novo (RM-011), passando pelo resolvedor real como no agente.
  intent:
    (intentOutput: Partial<ConversationIntentOutputType> & { intent: ConversationIntentEnum }): JamesScriptType =>
    (input) =>
      resolveConversationDecision({ reply: 'Certo.', ...intentOutput }, input),
  approve: (): JamesScriptType => () => ({ intent: ConversationIntentEnum.APPROVE, action: ConversationActionEnum.EXECUTE, reply: 'Fechado.' }),
}

function buildProject(seed: ProjectSeedType): ProjectEntity {
  return ProjectEntity.create({
    name: seed.name,
    slug: seed.slug,
    taskPrefix: seed.prefix,
    account: seed.professional ? AgentAccountEnum.WORK : AgentAccountEnum.PERSONAL,
    category: seed.professional ? ProjectCategoryEnum.PROFESSIONAL : ProjectCategoryEnum.PERSONAL,
    status: ProjectStatusEnum.ACTIVE,
    priority: ProjectPriorityEnum.HIGH,
    availableAgents: [AgentRoleEnum.DEVELOPER],
    workspacePath: '/tmp/' + seed.slug,
    settings: { repositories: seed.repositories },
    objectives: [],
  })
}

const asPort = <T>(value: unknown) => value as T

export type PlannerCallType = { request: string; account?: AgentAccountEnum; contextProject?: { slug: string; professional: boolean } }

export function createNousScenario(
  options: { plannedTasks?: PlannedTaskType[]; technicalDebate?: TechnicalDebateService; operationalQueries?: OperationalQueryService } = {},
) {
  const projects = PROJECT_SEEDS.map(buildProject)
  const reservedNumbers = new Map<string, number>()
  const projectRepository = {
    findMany: async () => [projects, projects.length],
    findAllActive: async () => projects,
    findOneById: async (id: string) => projects.find((project) => project.id === id),
    lockProject: async () => undefined,
    save: async () => undefined,
    reserveTaskNumbers: async (projectId: string, count: number) => {
      const start = reservedNumbers.get(projectId) ?? 0
      reservedNumbers.set(projectId, start + count)
      return Array.from({ length: count }, (_, index) => start + index + 1)
    },
  }
  const rows = new Map<string, ProjectTaskEntity>()
  const rowLocks = new DemandRowLocks()
  const taskRepository = {
    findManyByProject: async (projectId: string) => [...rows.values()].filter((task) => task.projectId === projectId),
    findManyByDemand: async (demandId: string) => [...rows.values()].filter((task) => task.demandId === demandId),
    findMany: async ({ filter }: { filter: { projectId: string; code: string } }) => {
      const found = [...rows.values()].filter((task) => task.projectId === filter.projectId && task.code === filter.code)
      return [found, found.length]
    },
    save: async (task: ProjectTaskEntity) => rows.set(task.id, task),
    lockDemand: async (demandId: string) => {
      await rowLocks.acquire(demandId)
      return [...rows.values()].filter((task) => task.demandId === demandId)
    },
    findOneById: async (id: string) => rows.get(id),
    findOneByExecutionTaskId: async (id: string) => [...rows.values()].find((task) => task.executionTaskIds.includes(id)),
    findOneByTrelloCardId: async (id: string) => [...rows.values()].find((task) => task.externalReferences.trello?.cardId === id),
    saveExternalReferences: async (id: string, refs: ProjectTaskEntity['externalReferences']) => rows.get(id)?.linkExternalReferences(refs),
    usage: async () => ({ tokens: 0, cost: 0 }),
  }
  const recordedEvents = new Set<string>()
  const activityLog: TaskActivityEntity[] = []
  const activityRepository = {
    recordEvent: async (id: string) => {
      if (recordedEvents.has(id)) return false
      recordedEvents.add(id)
      return true
    },
    save: async (activity: TaskActivityEntity) => activityLog.push(activity),
    findManySince: async () => [],
    findTransitions: async () => [],
    findLatestByTask: async (taskId: string) => activityLog.filter((activity) => activity.projectTaskId === taskId).at(-1),
    findMany: async ({ filter }: { filter: { projectTaskId?: string } }) => {
      const taskActivities = activityLog.filter((activity) => !filter.projectTaskId || activity.projectTaskId === filter.projectTaskId)
      return [taskActivities, taskActivities.length]
    },
  }
  type HarnessOutboxMessageType = { idempotencyKey: string; operation: string; payload: Record<string, unknown> }
  const outboxMessages: HarnessOutboxMessageType[] = []
  // Situação de cada entrega (pendente até o teste dizer o contrário), como a outbox real guardaria.
  const deliveryStatuses = new Map<string, OutboxStatusEnum>()
  const outbox = {
    enqueue: async (message: HarnessOutboxMessageType) => outboxMessages.push(message),
    findLatestDelivery: async (keyPrefix: string) => {
      const message = outboxMessages.filter((outboxMessage) => outboxMessage.idempotencyKey.startsWith(keyPrefix)).at(-1)
      return message ? { status: deliveryStatuses.get(message.idempotencyKey) ?? OutboxStatusEnum.PENDING } : undefined
    },
  }
  const agentMessages = { execute: async () => undefined, findMany: async () => [[], 0] }
  const unit = { run: <T>(work: () => Promise<T>) => rowLocks.transaction(work) }
  const board = new InMemoryProjectBoardAdapter()
  const planRevisionRepository = new PlanRevisionInMemoryRepository()
  const tracker = new ProjectTaskTrackerService(
    asPort(taskRepository),
    asPort(activityRepository),
    asPort(outbox),
    asPort(agentMessages),
    planRevisionRepository,
  )
  const jobs: { request: string }[] = []
  const humanDecisionRepository = new HumanDecisionInMemoryRepository()
  const humanDecisions = new HumanDecisionService(humanDecisionRepository, asPort(taskRepository))
  // Situação das execuções que o teste informa; sem registro, a execução consta como iniciada.
  const executionStates = new Map<string, { status: TaskStatusEnum; startedAt?: Date }>()
  const requeues: string[] = []
  const createTask = { execute: async (input: { request: string }) => (jobs.push(input), { id: crypto.randomUUID() }) }
  const executions = new ProjectExecutionService(
    asPort(unit),
    asPort(projectRepository),
    asPort(taskRepository),
    tracker,
    asPort(createTask),
    board,
    undefined,
    undefined,
    asPort({ execute: async (executionId: string) => void requeues.push(executionId) }),
    undefined,
    humanDecisions,
    asPort({ execute: async (id: string) => executionStates.get(id) ?? { status: TaskStatusEnum.RUNNING, startedAt: new Date() } }),
  )
  const plannedTasks = options.plannedTasks ?? [buildPlannedTask()]
  const plannerCalls: PlannerCallType[] = []
  let plannerError: Error | undefined
  // Saídas do planejador na ordem das chamadas; vazio = o plano padrão.
  const plannerOutputs: Record<string, unknown>[] = []
  const planner = {
    execute: async (input: { request: string; projects: { slug: string }[] }, options?: { account?: AgentAccountEnum }) => {
      plannerCalls.push({ request: input.request, account: options?.account, contextProject: CorrelationContext.get().contextProject })
      if (plannerError) throw plannerError
      return { output: { projectSlug: input.projects[0].slug, tasks: plannedTasks, ...plannerOutputs.shift() } }
    },
  }
  const gateway = new McpGateway(asPort({ read: async () => [] }))
  const resolver = new ProjectResolver(asPort(projectRepository), { entries: async () => [] }, gateway)
  const atlas = new AtlasService(
    asPort(unit),
    asPort(projectRepository),
    asPort(taskRepository),
    asPort(activityRepository),
    tracker,
    executions,
    asPort(planner),
    board,
    new AgentMentionSubscriptionService(),
    asPort(outbox),
    asPort(agentMessages),
    resolver,
    gateway,
    undefined,
    undefined,
    humanDecisions,
  )

  let conversation = ConversationEntity.create({ channel: ConversationChannelEnum.WHATSAPP, requesterId: 'owner-chat' })
  const history: ConversationMessageEntity[] = []
  const conversationHistory = {
    findOrCreateConversation: async () => ConversationOrmEntity.fromModel(conversation).toModel(),
    findRecentMessages: async () => history.slice(-20),
    appendMessage: async (props: Parameters<typeof ConversationMessageEntity.create>[0]) => {
      const conversationMessageEntity = ConversationMessageEntity.create(props)
      history.push(conversationMessageEntity)
      return conversationMessageEntity
    },
    findMessageById: async (id: string) => history.find((conversationMessageEntity) => conversationMessageEntity.id === id)!,
    // Pela ordem de gravação, como o banco por horário (os testes gravam várias mensagens no mesmo milissegundo).
    findMessagesAfter: async (_conversationId: string, marker: ConversationSummaryMarkerType | undefined, limit: number) => {
      const markerIndex = marker ? history.findIndex((conversationMessageEntity) => conversationMessageEntity.id === marker.toMessageId) : -1
      return history.slice(markerIndex + 1, markerIndex + 1 + limit)
    },
    saveConversation: async (saved: ConversationEntity) => {
      conversation = saved
    },
  }
  // Um repositório de eventos compartilhado entre "processos": `restart()` troca o serviço (novo id de processo), não os dados.
  const inboundEventRepository = new InboundEventInMemoryRepository()
  // Compartilhado entre "processos", como o banco: preferências sobrevivem ao restart().
  const userDirectiveRepository = new UserDirectiveInMemoryRepository()
  const memoryFactRepository = new MemoryFactInMemoryRepository()
  const conversationSummaryRepository = new ConversationSummaryInMemoryRepository()
  // Resumidor falso: devolve o roteiro e registra o que leu e em qual conta rodou.
  type SummarizerOutputType = {
    summary: string
    facts: { subject: string; statement: string; kind: 'decision' | 'fact' | 'hypothesis'; confirmedByOwner: boolean }[]
  }
  let summarizerScript: (input: ConversationSummarizerInputType) => SummarizerOutputType = () => ({ summary: 'Conversa antiga resumida.', facts: [] })
  const summarizerInputs: ConversationSummarizerInputType[] = []
  const summarizerContexts: (ContextProjectType | undefined)[] = []
  const conversationSummarizerAgent = {
    execute: async (input: ConversationSummarizerInputType) => {
      summarizerInputs.push(input)
      summarizerContexts.push(CorrelationContext.get().contextProject)
      return { output: summarizerScript(input) }
    },
  }
  const memoryTombstoneRepository = new MemoryTombstoneInMemoryRepository()
  const projectMemory = new ProjectMemoryService(memoryFactRepository, conversationSummaryRepository, asPort(unit), memoryTombstoneRepository)
  const buildSummaryService = () =>
    new ConversationSummaryService(
      asPort(conversationHistory),
      asPort(conversationSummarizerAgent),
      conversationSummaryRepository,
      projectMemory,
      asPort(unit),
      memoryTombstoneRepository,
    )
  let conversationSummaryService = buildSummaryService()
  const jamesInputs: ConversationalInputType[] = []
  // Projeto em cujo contexto o James rodou (o runtime real escolhe a conta por ele). undefined = conta pessoal sem projeto.
  const jamesContexts: (ContextProjectType | undefined)[] = []
  let jamesWorkAccountError: Error | undefined
  let script: JamesScriptType = james.reply()
  const conversationalAgent = {
    execute: async (input: ConversationalInputType) => {
      const contextProject = CorrelationContext.get().contextProject
      if (contextProject?.professional && jamesWorkAccountError) throw jamesWorkAccountError
      jamesInputs.push(input)
      jamesContexts.push(contextProject)
      return { output: { action: ConversationActionEnum.REPLY, reply: 'Beleza.', ...script(input) } }
    },
  }
  const legacyTasks: unknown[] = []
  const buildUseCase = () =>
    new HandleConversationMessageUseCase(
      asPort(unit),
      asPort(conversationHistory),
      asPort(conversationalAgent),
      asPort({ execute: async (input: unknown) => (legacyTasks.push(input), { id: crypto.randomUUID() }) }),
      asPort({}),
      asPort({}),
      new InboundEventService(inboundEventRepository),
      atlas,
      new UserDirectiveService(userDirectiveRepository, asPort(unit)),
      projectMemory,
      conversationSummaryService,
      new MemoryControlService(
        userDirectiveRepository,
        memoryFactRepository,
        conversationSummaryRepository,
        memoryTombstoneRepository,
        asPort(conversationHistory),
        asPort(unit),
      ),
      options.technicalDebate,
      options.operationalQueries,
    )
  let useCase = buildUseCase()
  const sentReplies: string[] = []
  const confirmReplySent = new ConfirmReplySentUseCase(new InboundEventService(inboundEventRepository))

  // Como o ReceiveWhatsAppMessageUseCase: decide, "envia" e confirma o envio. `deliver: false` simula queda antes do envio.
  async function receive(dto: HandleConversationMessageDTO, deliver: boolean) {
    const conversationReplyDTO = await useCase.execute(dto)
    if (conversationReplyDTO.duplicate || !deliver) return conversationReplyDTO
    sentReplies.push(conversationReplyDTO.reply)
    if (conversationReplyDTO.eventId)
      await confirmReplySent.execute({ channel: dto.channel, requesterId: dto.requesterId, eventId: conversationReplyDTO.eventId })
    return conversationReplyDTO
  }

  // Novo processo (outro id de reserva) sobre os mesmos dados.
  function restart() {
    conversationSummaryService = buildSummaryService()
    useCase = buildUseCase()
  }

  // Uma mensagem do dono no chat individual. `messageId` fixo simula a reentrega do mesmo evento.
  async function send(
    text: string,
    jamesScript: JamesScriptType = james.reply(),
    messageId: string = crypto.randomUUID(),
    { deliver = true, sentAt, quotedText }: { deliver?: boolean; sentAt?: Date; quotedText?: string } = {},
  ) {
    script = jamesScript
    return receive(
      { channel: ConversationChannelEnum.WHATSAPP, requesterId: 'owner-chat', text, eventId: messageId, ownerMessageId: messageId, sentAt, quotedText },
      deliver,
    )
  }

  // A conta de trabalho do James fica indisponível (só afeta rodadas de projeto profissional).
  function failJamesOnWorkAccount(error = new Error('work account unavailable')) {
    jamesWorkAccountError = error
  }

  async function sendAsGuest(text: string, jamesScript: JamesScriptType = james.reply()) {
    script = jamesScript
    return receive({ channel: ConversationChannelEnum.WHATSAPP, requesterId: 'guest-chat', text, eventId: crypto.randomUUID() }, true)
  }

  const demands = () => [...rows.values()].filter((task) => task.isDemandRoot)
  const snapshot = () => ({
    demands: demands().length,
    openDemands: demands().filter((task) => !task.isClosed).length,
    approvals: activityLog.filter((activity) => activity.toProps().type === TaskActivityTypeEnum.APPROVED).length,
    jobs: jobs.length + legacyTasks.length,
    plannerCalls: plannerCalls.length,
    outbox: outboxMessages.length,
  })

  return {
    send,
    sendAsGuest,
    failPlanner: (error: Error) => {
      plannerError = error
    },
    recoverPlanner: () => {
      plannerError = undefined
    },
    planNext: (...outputs: Record<string, unknown>[]) => {
      plannerOutputs.push(...outputs)
    },
    snapshot,
    demands,
    project: (slug: string) => projects.find((project) => project.slug === slug)!,
    pending: () => conversation.pendingProject,
    pendingPlan: () => conversation.pendingPlan,
    history,
    jamesInputs,
    jamesContexts,
    sentReplies,
    restart,
    userDirectives: userDirectiveRepository,
    memoryFacts: memoryFactRepository,
    tombstones: memoryTombstoneRepository,
    summaries: conversationSummaryRepository,
    summarizerInputs,
    summarizerContexts,
    summarizeNext: (script: typeof summarizerScript) => {
      summarizerScript = script
    },
    // Espera o resumo que roda depois da resposta (fora do caminho dela).
    memoryIdle: () => conversationSummaryService.whenIdle(),
    planRevisions: () => planRevisionRepository.revisions,
    failJamesOnWorkAccount,
    plannerCalls,
    jobs,
    requeues,
    rows,
    outboxMessages,
    executions,
    executionStates,
    humanDecisions: () => humanDecisionRepository.decisions,
    // A execução parou com uma pergunta: registra o bloqueio e entrega a pergunta na conversa, como o ExecuteTaskUseCase.
    askOwner: async (task: ProjectTaskEntity, question: string) => {
      const executionTaskId = task.executionTaskIds.at(-1)!
      await executions.record({ executionTaskId, stage: ProjectExecutionStageEnum.PLANNED })
      await executions.record({
        executionTaskId,
        stage: ProjectExecutionStageEnum.BLOCKED,
        resultSummary: question,
        blockingQuestionsCount: 1,
        askedRequesterId: 'owner-chat',
      })
      history.push(
        ConversationMessageEntity.create({
          conversationId: conversation.id,
          role: ConversationMessageRoleEnum.ASSISTANT,
          text: `[${task.code}] Parei no meio da execução porque preciso de uma decisão sua:\n- ${question}`,
        }),
      )
    },
    activities: () => activityLog,
    linkTrello: (slug: string) => projects.find((project) => project.slug === slug)!.linkTrelloBoard({ boardId: 'board-' + slug, listIds: {}, labelIds: {} }),
    // Marca a última entrega de sincronização do cartão da tarefa, como o despachante da outbox faria.
    settleCardSync: (taskId: string, status: OutboxStatusEnum) => {
      outboxMessages
        .filter((outboxMessage) => outboxMessage.idempotencyKey.includes(':' + taskId + ':'))
        .forEach((outboxMessage) => deliveryStatuses.set(outboxMessage.idempotencyKey, status))
    },
    confirmCard: (taskId: string, cardId: string) => {
      const task = rows.get(taskId)!
      task.linkExternalReferences({ trello: { boardId: 'board', cardId, syncedVersion: task.version } })
    },
  }
}

export type NousScenarioType = ReturnType<typeof createNousScenario>
