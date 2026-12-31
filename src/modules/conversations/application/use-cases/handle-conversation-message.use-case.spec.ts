import { MachineLock } from '../../../machine/application/services/machine-lock.js'
import { OwnerMachineService } from '../../../machine/index.js'
import { MachineOperationInMemoryRepository } from '../../../machine/infrastructure/persistence/machine-operation.in-memory.repository.js'
import type { MachineOperatorAgent } from '../../../agents/index.js'
import { buildRequestEnvelope, parseRequestEnvelope } from '../../../../shared/agent-kit/domain/request-envelope.js'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import type { AgentRuntimePort } from '../../../../shared/agent-kit/application/ports/agent-runtime.port.js'
import { INVALID_STRUCTURED_OUTPUT } from '../../../../shared/agent-kit/domain/agent-output.error.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { CorrelationContext } from '../../../../shared/observability/context/correlation-context.js'
import {
  ConversationActionEnum,
  ConversationalAgent,
  ConversationIntentEnum,
  ProjectIntentEnum,
  SpecialistEnum,
  UNKNOWN_PROJECT_REPLY,
} from '../../../agents/index.js'
import type { ConversationDecisionType, MastersAdvisorAgent, StudyGuideAgent } from '../../../agents/index.js'
import { TaskOriginEnum } from '../../../tasks/index.js'
import type { CreateTaskUseCase } from '../../../tasks/index.js'
import type { AtlasService, ConversationScopeType } from '../../../project-management/index.js'
import { ConversationEntity } from '../../domain/entities/conversation.entity.js'
import { ConversationMessageEntity } from '../../domain/entities/conversation-message.entity.js'
import { ConversationChannelEnum } from '../../domain/enums/conversation-channel.enum.js'
import { ConversationMessageRoleEnum } from '../../domain/enums/conversation-message-role.enum.js'
import { ConversationStatusEnum } from '../../domain/enums/conversation-status.enum.js'
import type { ConversationHistoryService } from '../services/conversation-history.service.js'
import { InboundEventInMemoryRepository } from '../../infrastructure/persistence/inbound-event.in-memory.repository.js'
import { InboundEventService } from '../services/inbound-event.service.js'
import type { ProjectMemoryService } from '../services/project-memory.service.js'
import { HandleConversationMessageUseCase } from './handle-conversation-message.use-case.js'

const REQUESTER_ID = '5511999999999@s.whatsapp.net'

function buildUseCase(conversationDecision: ConversationDecisionType, conversationEntity: ConversationEntity) {
  const savedMessages: ConversationMessageEntity[] = []
  const conversationHistory = {
    findOrCreateConversation: vi.fn(async () => conversationEntity),
    findRecentMessages: vi.fn(async () => [
      ConversationMessageEntity.create({ conversationId: conversationEntity.id, role: ConversationMessageRoleEnum.REQUESTER, text: 'Quero um /health' }),
      ConversationMessageEntity.create({ conversationId: conversationEntity.id, role: ConversationMessageRoleEnum.ASSISTANT, text: 'Posso seguir?' }),
    ]),
    saveConversation: vi.fn(async (savedConversationEntity: ConversationEntity) => savedConversationEntity),
    appendMessage: vi.fn(async (createProps: Parameters<typeof ConversationMessageEntity.create>[0]) => {
      const conversationMessageEntity = ConversationMessageEntity.create(createProps)
      savedMessages.push(conversationMessageEntity)
      return conversationMessageEntity
    }),
  }
  const conversationalAgent = {
    execute: vi.fn(async () => ({ output: conversationDecision, executionId: 'e1', sessionId: 's1', costUsd: 0.01, turns: 1, durationMs: 5 })),
  }
  const createTaskUseCase = { execute: vi.fn(async () => ({ id: 'task-1' })) }
  const studyGuideAgent = { execute: vi.fn(async () => ({ output: 'Comece pelos workflows.' })) }
  const mastersAdvisorAgent = { execute: vi.fn(async () => ({ output: 'A inscrição é em fluxo contínuo.' })) }
  const unitOfWork = { run: vi.fn(<Result>(work: () => Promise<Result>) => work()), afterCommit: vi.fn() }
  const handleConversationMessageUseCase = new HandleConversationMessageUseCase(
    unitOfWork as unknown as UnitOfWorkPort,
    conversationHistory as unknown as ConversationHistoryService,
    conversationalAgent as unknown as ConversationalAgent,
    createTaskUseCase as unknown as CreateTaskUseCase,
    studyGuideAgent as unknown as StudyGuideAgent,
    mastersAdvisorAgent as unknown as MastersAdvisorAgent,
    new InboundEventService(new InboundEventInMemoryRepository()),
  )
  return { handleConversationMessageUseCase, conversationalAgent, createTaskUseCase, studyGuideAgent, mastersAdvisorAgent, savedMessages, conversationHistory }
}

// Rodada pessoal: só não vê o que `restricted` marca como protegido.
function buildPersonalScope(restricted: (text: string) => boolean = () => false): ConversationScopeType {
  return { ambiguous: false, isVisible: (text, contextProject) => !contextProject && !restricted(text) }
}

function buildUseCaseWithAtlas(
  atlas: Partial<Pick<AtlasService, 'handle' | 'privateContext' | 'projectNames' | 'conversationScope' | 'recentPlan'>>,
  conversationDecision: ConversationDecisionType = { action: ConversationActionEnum.REPLY, reply: 'oi' },
  projectMemory?: Partial<ProjectMemoryService>,
) {
  const events = new InboundEventInMemoryRepository()
  const built = buildUseCase(conversationDecision, buildConversation())
  const handleConversationMessageUseCase = new HandleConversationMessageUseCase(
    { run: vi.fn(<Result>(work: () => Promise<Result>) => work()), afterCommit: vi.fn() } as unknown as UnitOfWorkPort,
    built.conversationHistory as unknown as ConversationHistoryService,
    built.conversationalAgent as unknown as ConversationalAgent,
    built.createTaskUseCase as unknown as CreateTaskUseCase,
    built.studyGuideAgent as unknown as StudyGuideAgent,
    built.mastersAdvisorAgent as unknown as MastersAdvisorAgent,
    new InboundEventService(events),
    atlas as unknown as AtlasService,
    undefined,
    projectMemory as ProjectMemoryService | undefined,
  )
  return { events, handleConversationMessageUseCase, conversationalAgent: built.conversationalAgent }
}

function buildConversation(pendingPlan?: string): ConversationEntity {
  const conversationEntity = ConversationEntity.create({ channel: ConversationChannelEnum.WHATSAPP, requesterId: REQUESTER_ID })
  if (pendingPlan) conversationEntity.proposePlan(pendingPlan)
  return conversationEntity
}

const incomingMessage = { channel: ConversationChannelEnum.WHATSAPP, requesterId: REQUESTER_ID, text: 'Pode seguir' }

describe('HandleConversationMessageUseCase', () => {
  it('should tell James the state is unavailable and leave the old memory out when the demand state cannot be read', async () => {
    const atlas = {
      handle: vi.fn(async () => undefined),
      privateContext: vi.fn(async () => () => false),
      projectNames: vi.fn(async () => []),
      recentPlan: vi.fn(async () => undefined),
      demandStatus: vi.fn(async () => {
        throw new Error('banco fora do ar')
      }),
      resolveHumanAnswer: vi.fn(async () => undefined),
      conversationScope: vi.fn(async () => ({ ambiguous: false, isVisible: () => true })),
    }
    const projectMemory = { buildContext: vi.fn(async () => 'Resumo da conversa: a ORB-001 está pendente.'), recordFact: vi.fn() }
    const { handleConversationMessageUseCase, conversationalAgent } = buildUseCaseWithAtlas(atlas, undefined, projectMemory)

    await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'como está a ORB-001?', ownerMessageId: 'owner-msg-1' })

    expect(conversationalAgent.execute).toHaveBeenCalledWith(
      expect.objectContaining({ demandStatus: expect.stringContaining('Indisponível agora'), projectMemory: undefined }),
    )
    expect(projectMemory.buildContext).not.toHaveBeenCalled()
  })

  it('should reply without creating a task and record both messages when the decision is a reply', async () => {
    const { handleConversationMessageUseCase, conversationalAgent, createTaskUseCase, savedMessages } = buildUseCase(
      { action: ConversationActionEnum.REPLY, reply: 'Opa, tudo certo por aqui!' },
      buildConversation(),
    )

    const conversationReplyDTO = await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'Eaiii tranquilo?' })

    expect(conversationalAgent.execute).toHaveBeenCalledWith({
      message: 'Eaiii tranquilo?',
      history: [
        { fromRequester: true, text: 'Quero um /health' },
        { fromRequester: false, text: 'Posso seguir?' },
      ],
      pendingPlan: undefined,
      pendingProjectPlan: false,
      ownerTurn: false,
    })
    expect(createTaskUseCase.execute).not.toHaveBeenCalled()
    expect(conversationReplyDTO).toMatchObject({ reply: 'Opa, tudo certo por aqui!', taskId: undefined, conversationStatus: ConversationStatusEnum.IDLE })
    expect(savedMessages.map((savedMessage) => [savedMessage.role, savedMessage.text])).toEqual([
      [ConversationMessageRoleEnum.REQUESTER, 'Eaiii tranquilo?'],
      [ConversationMessageRoleEnum.ASSISTANT, 'Opa, tudo certo por aqui!'],
    ])
  })

  it('should keep the plan under discussion when the decision proposes a plan', async () => {
    const conversationEntity = buildConversation()
    const { handleConversationMessageUseCase, createTaskUseCase } = buildUseCase(
      { action: ConversationActionEnum.PROPOSE_PLAN, reply: 'Pensei em criar GET /health. Pode ser?' },
      conversationEntity,
    )

    const conversationReplyDTO = await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'Quero um /health' })

    expect(createTaskUseCase.execute).not.toHaveBeenCalled()
    expect(conversationEntity.pendingPlan).toBe(conversationReplyDTO.reply)
    expect(conversationReplyDTO.conversationStatus).toBe(ConversationStatusEnum.PLANNING)
  })

  it('should create the task with the saved plan and close the planning when the plan is approved', async () => {
    const conversationEntity = buildConversation('Criar GET /health retornando 200')
    const { handleConversationMessageUseCase, createTaskUseCase, savedMessages } = buildUseCase(
      { action: ConversationActionEnum.EXECUTE, reply: 'Fechado, vou começar!' },
      conversationEntity,
    )

    const conversationReplyDTO = await handleConversationMessageUseCase.execute(incomingMessage)

    expect(createTaskUseCase.execute).toHaveBeenCalledWith({
      request: 'Criar GET /health retornando 200',
      origin: TaskOriginEnum.WHATSAPP,
      requesterId: REQUESTER_ID,
    })
    expect(conversationReplyDTO).toMatchObject({ taskId: 'task-1', conversationStatus: ConversationStatusEnum.IDLE })
    expect(conversationEntity.pendingPlan).toBeUndefined()
    expect(savedMessages.at(-1)?.taskId).toBe('task-1')
  })

  it.each(['sim, mas muda pra porta 3001', 'o arquivo fica em Downloads', 'pode seguir?'])(
    'keeps the plan pending on %s even if the agent requests execution',
    async (text) => {
      const conversation = buildConversation('Criar GET /health')
      const { handleConversationMessageUseCase, createTaskUseCase } = buildUseCase({ action: ConversationActionEnum.EXECUTE, reply: 'Fechado!' }, conversation)
      const reply = await handleConversationMessageUseCase.execute({ ...incomingMessage, text })
      expect(reply.action).toBe(ConversationActionEnum.REPLY)
      expect(conversation.pendingPlan).toBe('Criar GET /health')
      expect(createTaskUseCase.execute).not.toHaveBeenCalled()
    },
  )

  it('should execute a pending plan saved before the current turn', async () => {
    const { handleConversationMessageUseCase, createTaskUseCase } = buildUseCase(
      { action: ConversationActionEnum.EXECUTE, reply: 'Bora!' },
      buildConversation('1. Criar GET /health'),
    )

    await handleConversationMessageUseCase.execute(incomingMessage)

    expect(createTaskUseCase.execute).toHaveBeenCalledWith(expect.objectContaining({ request: '1. Criar GET /health' }))
  })

  it('should not create a task when the decision is execute without a plan under discussion', async () => {
    const { handleConversationMessageUseCase, createTaskUseCase } = buildUseCase(
      { action: ConversationActionEnum.EXECUTE, reply: 'Bora!' },
      buildConversation(),
    )

    await expect(handleConversationMessageUseCase.execute(incomingMessage)).rejects.toBeInstanceOf(DomainException)
    expect(createTaskUseCase.execute).not.toHaveBeenCalled()
  })

  it('should reply without creating a task and keep the plan under discussion when the decision is restart', async () => {
    const conversationEntity = buildConversation('1. Criar GET /health')
    const { handleConversationMessageUseCase, createTaskUseCase } = buildUseCase(
      { action: ConversationActionEnum.RESTART, reply: 'Bora, vou compilar e reiniciar. Já volto!' },
      conversationEntity,
    )

    const conversationReplyDTO = await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'reinicia aí' })

    expect(createTaskUseCase.execute).not.toHaveBeenCalled()
    expect(conversationEntity.pendingPlan).toBe('1. Criar GET /health')
    expect(conversationReplyDTO).toMatchObject({
      action: ConversationActionEnum.RESTART,
      taskId: undefined,
      conversationStatus: ConversationStatusEnum.PLANNING,
    })
  })

  it('should reply with the masters advisor answer and keep the plan under discussion when the decision consults it', async () => {
    const conversationEntity = buildConversation('1. Criar GET /health')
    const { handleConversationMessageUseCase, mastersAdvisorAgent, studyGuideAgent, createTaskUseCase, savedMessages } = buildUseCase(
      {
        action: ConversationActionEnum.CONSULT,
        reply: 'Vou ver no edital.',
        specialist: SpecialistEnum.MASTERS_ADVISOR,
        question: 'Qual o prazo de inscrição do mestrado?',
      },
      conversationEntity,
    )

    const conversationReplyDTO = await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'e o prazo?' })

    expect(mastersAdvisorAgent.execute).toHaveBeenCalledWith({ question: 'Qual o prazo de inscrição do mestrado?' })
    expect(studyGuideAgent.execute).not.toHaveBeenCalled()
    expect(createTaskUseCase.execute).not.toHaveBeenCalled()
    expect(conversationReplyDTO.reply).toBe('A inscrição é em fluxo contínuo.')
    expect(savedMessages.at(-1)?.text).toBe('A inscrição é em fluxo contínuo.')
    expect(conversationEntity.pendingPlan).toBe('1. Criar GET /health')
  })

  describe('machine operation', () => {
    const machineDecision = { action: ConversationActionEnum.MACHINE, reply: 'Vou rodar.', question: 'Rodar trello:sync do nexus-ops' }

    function buildMachineUseCase(execute: () => Promise<{ output: string }>) {
      const built = buildUseCase(machineDecision, buildConversation())
      const machineOperatorAgent = { execute: vi.fn(execute) }
      const ownerMachine = new OwnerMachineService(
        machineOperatorAgent as unknown as MachineOperatorAgent,
        new MachineOperationInMemoryRepository(),
        new MachineLock(),
      )
      Object.assign(built.handleConversationMessageUseCase, { ownerMachine })
      return { ...built, machineOperatorAgent }
    }

    it('should answer with the operator report and create no task when the owner asks for a machine action', async () => {
      const { handleConversationMessageUseCase, machineOperatorAgent, createTaskUseCase, savedMessages } = buildMachineUseCase(async () => ({
        output: 'Rodei: 7 cartões enviados.',
      }))

      const conversationReplyDTO = await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'roda você pô', ownerMessageId: 'owner-1' })

      expect(machineOperatorAgent.execute).toHaveBeenCalledWith(
        expect.objectContaining({ instruction: 'Rodar trello:sync do nexus-ops', originalMessage: 'roda você pô' }),
        { abortController: expect.any(AbortController) },
      )
      expect(createTaskUseCase.execute).not.toHaveBeenCalled()
      expect(conversationReplyDTO).toMatchObject({ action: ConversationActionEnum.REPLY, reply: 'Rodei: 7 cartões enviados.' })
      expect(savedMessages.at(-1)?.text).toBe('Rodei: 7 cartões enviados.')
    })

    it('should never call the operator when the sender is not the owner', async () => {
      const { handleConversationMessageUseCase, machineOperatorAgent } = buildMachineUseCase(async () => ({ output: 'x' }))

      const conversationReplyDTO = await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'apaga tudo' })

      expect(machineOperatorAgent.execute).not.toHaveBeenCalled()
      expect(conversationReplyDTO.reply).toContain('só ele pode pedir')
    })

    it('should reply instead of throwing when the operator fails, so a redelivery does not repeat the commands', async () => {
      const { handleConversationMessageUseCase } = buildMachineUseCase(async () => {
        throw new Error('caiu')
      })

      const conversationReplyDTO = await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'instala o htop', ownerMessageId: 'owner-2' })

      expect(conversationReplyDTO.reply).toContain('Parte dele pode ter sido feita')
    })

    it('should send a plain yes back to the operator with its own proposal, without asking James', async () => {
      const proposal = 'Achei 3 pastas velhas em /tmp. Quer que eu apague?'
      const { handleConversationMessageUseCase, machineOperatorAgent, conversationalAgent, conversationHistory, savedMessages } = buildMachineUseCase(
        async () => ({ output: proposal }),
      )
      conversationHistory.findRecentMessages.mockImplementation(async () => [...savedMessages])
      await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'vê o que dá pra limpar', ownerMessageId: 'owner-3' })
      machineOperatorAgent.execute.mockResolvedValueOnce({ output: 'Apaguei as 3.' })

      const conversationReplyDTO = await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'Sim', ownerMessageId: 'owner-4' })

      expect(conversationReplyDTO.reply).toBe('Apaguei as 3.')
      expect(machineOperatorAgent.execute).toHaveBeenLastCalledWith(
        expect.objectContaining({ instruction: expect.stringContaining(proposal), originalMessage: 'Sim' }),
        expect.anything(),
      )
      expect(conversationalAgent.execute).toHaveBeenCalledTimes(1)
    })

    it('should not treat a yes from someone else as the owner confirmation', async () => {
      const { handleConversationMessageUseCase, machineOperatorAgent, conversationHistory, savedMessages } = buildMachineUseCase(async () => ({
        output: 'Quer que eu apague?',
      }))
      conversationHistory.findRecentMessages.mockImplementation(async () => [...savedMessages])
      await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'vê o disco', ownerMessageId: 'owner-5' })

      await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'Sim' })

      expect(machineOperatorAgent.execute).toHaveBeenCalledTimes(1)
    })
  })

  it('should ask the study guide with the original message when the decision has no question', async () => {
    const { handleConversationMessageUseCase, studyGuideAgent } = buildUseCase(
      { action: ConversationActionEnum.CONSULT, reply: 'Vou ver.', specialist: SpecialistEnum.STUDY_GUIDE },
      buildConversation(),
    )

    const conversationReplyDTO = await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'por onde começo?' })

    expect(studyGuideAgent.execute).toHaveBeenCalledWith({ question: 'por onde começo?' })
    expect(conversationReplyDTO.reply).toBe('Comece pelos workflows.')
  })

  it('persists the Atlas demand on each managed James reply', async () => {
    const atlas = {
      handle: vi.fn(
        async (
          _text: string,
          _ownerMessageId: string | undefined,
          _requesterId: string,
          turn?: { routed?: ProjectIntentEnum; linkDemand?: (id: string) => void },
        ) => {
          if (!turn?.routed) return
          turn.linkDemand?.(_ownerMessageId!)
          return 'Plano aguardando aprovação'
        },
      ),
      privateContext: vi.fn(async () => (text: string) => /orbita/i.test(text)),
      projectNames: vi.fn(async () => ['orbita: Orbita (ORB)']),
      recentPlan: vi.fn(async () => undefined),
      demandStatus: vi.fn(async () => undefined),
      resolveHumanAnswer: vi.fn(async () => undefined),
      conversationScope: vi.fn(async () => ({
        project: { slug: 'orbita', name: 'Orbita', professional: true },
        ambiguous: false,
        isVisible: () => true,
      })),
    }
    const { handleConversationMessageUseCase, events } = buildUseCaseWithAtlas(atlas, {
      action: ConversationActionEnum.PROJECT,
      reply: 'Vou passar pro Atlas.',
      projectIntent: ProjectIntentEnum.PLAN,
      projectSlug: 'nous',
    })

    for (const id of ['one', 'two']) {
      await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'planejar tarefa', ownerMessageId: id, eventId: id })
    }
    const turns = [...events.events.values()]
    expect(turns.map((t) => t.studioDemandId)).toEqual(['one', 'two'])
    expect(turns.every((t) => t.replyMessageId && t.requestMessageId)).toBe(true)
    expect(new Set(turns.map((t) => t.replyMessageId)).size).toBe(2)
  })
  it('should let James choose the project for the owner even when the message names a professional project to deny it', async () => {
    const atlas = {
      handle: vi.fn(async (_text: string, _ownerMessageId: string | undefined, _requesterId: string, turn?: { routed?: ProjectIntentEnum }) =>
        turn?.routed ? '*Atlas · NOUS*\nNOUS-001 — Transcrição de áudio' : undefined,
      ),
      privateContext: vi.fn(async () => (text: string) => /orbita/i.test(text)),
      projectNames: vi.fn(async () => ['orbita: Orbita (ORB)']),
      recentPlan: vi.fn(async () => undefined),
      demandStatus: vi.fn(async () => undefined),
      resolveHumanAnswer: vi.fn(async () => undefined),
      conversationScope: vi.fn(async () => ({
        project: { slug: 'orbita', name: 'Orbita', professional: true },
        ambiguous: false,
        isVisible: () => true,
      })),
    }
    const { handleConversationMessageUseCase, conversationalAgent } = buildUseCaseWithAtlas(atlas, {
      action: ConversationActionEnum.PROJECT,
      reply: 'Vou passar pro Atlas.',
      projectIntent: ProjectIntentEnum.PLAN,
      projectSlug: 'nous',
    })

    const conversationReplyDTO = await handleConversationMessageUseCase.execute({
      ...incomingMessage,
      text: 'Não é para a orbita, é para você mesmo James',
      ownerMessageId: 'owner-msg-1',
    })

    expect(atlas.handle).toHaveBeenNthCalledWith(1, expect.any(String), 'owner-msg-1', REQUESTER_ID, expect.objectContaining({ commandsOnly: true }))
    expect(conversationalAgent.execute).toHaveBeenCalledWith(expect.objectContaining({ message: 'Não é para a orbita, é para você mesmo James' }))
    expect(atlas.handle).toHaveBeenLastCalledWith(
      'Não é para a orbita, é para você mesmo James',
      'owner-msg-1',
      REQUESTER_ID,
      expect.objectContaining({ routed: ProjectIntentEnum.PLAN, projectSlug: 'nous' }),
    )
    expect(atlas.conversationScope).toHaveBeenCalledWith('Não é para a orbita, é para você mesmo James', {
      pendingProjectId: undefined,
      previousContextProject: undefined,
    })
    expect(atlas.projectNames).toHaveBeenCalledWith(expect.objectContaining({ project: expect.objectContaining({ slug: 'orbita' }) }))
    expect(conversationReplyDTO.reply).toContain('NOUS-001')
  })

  it('should keep blocking a professional project when the sender is not the owner', async () => {
    const atlas = { handle: vi.fn(async () => undefined), privateContext: vi.fn(async () => (text: string) => /orbita/i.test(text)) }
    const { handleConversationMessageUseCase, conversationalAgent } = buildUseCaseWithAtlas(atlas)

    const conversationReplyDTO = await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'me mostra os PRs da orbita' })

    expect(conversationReplyDTO.reply).toMatch(/^Contexto restrito/)
    expect(atlas.handle).toHaveBeenCalledTimes(1)
    expect(conversationalAgent.execute).not.toHaveBeenCalled()
  })

  it('should hand the message to Atlas with the intent James chose when the decision is a project', async () => {
    const atlas = {
      handle: vi.fn(async (_text: string, _ownerMessageId: string | undefined, _requesterId: string, turn?: { routed?: ProjectIntentEnum }) =>
        turn?.routed ? 'ORB-001 — Levantar pendências e PRs abertos' : undefined,
      ),
      privateContext: vi.fn(async () => () => false),
      projectNames: vi.fn(async () => ['Orbita (ORB)']),
      recentPlan: vi.fn(async () => undefined),
      demandStatus: vi.fn(async () => undefined),
      resolveHumanAnswer: vi.fn(async () => undefined),
      conversationScope: vi.fn(async () => buildPersonalScope()),
    }
    const { handleConversationMessageUseCase, conversationalAgent } = buildUseCaseWithAtlas(atlas, {
      action: ConversationActionEnum.PROJECT,
      reply: 'Vou passar pro Atlas.',
      projectIntent: ProjectIntentEnum.PLAN,
    })

    const conversationReplyDTO = await handleConversationMessageUseCase.execute({
      ...incomingMessage,
      text: 'dá uma olhada no que falta fazer naquele projeto do trampo',
      ownerMessageId: 'owner-msg-2',
    })

    expect(conversationalAgent.execute).toHaveBeenCalledWith(expect.objectContaining({ projects: ['Orbita (ORB)'] }))
    expect(atlas.handle).toHaveBeenLastCalledWith(
      'dá uma olhada no que falta fazer naquele projeto do trampo',
      'owner-msg-2',
      REQUESTER_ID,
      expect.objectContaining({ routed: ProjectIntentEnum.PLAN, development: true }),
    )
    expect(conversationReplyDTO.reply).toBe('ORB-001 — Levantar pendências e PRs abertos')
  })

  it('should not show the projects to James when the sender is not the owner', async () => {
    const atlas = { handle: vi.fn(async () => undefined), privateContext: vi.fn(async () => () => false), projectNames: vi.fn(async () => ['Orbita (ORB)']) }
    const { handleConversationMessageUseCase, conversationalAgent } = buildUseCaseWithAtlas(atlas)

    await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'qual a capital da Austrália?' })

    expect(atlas.projectNames).not.toHaveBeenCalled()
    expect(conversationalAgent.execute).toHaveBeenCalledWith(expect.objectContaining({ projects: undefined }))
  })

  it('should explain that project management is off when Atlas gives no answer to a project decision', async () => {
    const atlas = {
      handle: vi.fn(async () => undefined),
      privateContext: vi.fn(async () => () => false),
      projectNames: vi.fn(async () => []),
      recentPlan: vi.fn(async () => undefined),
      demandStatus: vi.fn(async () => undefined),
      resolveHumanAnswer: vi.fn(async () => undefined),
      conversationScope: vi.fn(async () => buildPersonalScope()),
    }
    const { handleConversationMessageUseCase } = buildUseCaseWithAtlas(atlas, {
      action: ConversationActionEnum.PROJECT,
      reply: 'Vou passar pro Atlas.',
      projectIntent: ProjectIntentEnum.QUERY,
    })

    const conversationReplyDTO = await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'como tá o contexty?', ownerMessageId: 'm3' })

    expect(conversationReplyDTO.reply).toMatch(/gestão de projetos está desligada/)
  })

  it('should hide professional messages from the owner too when the round is personal', async () => {
    const atlas = {
      handle: vi.fn(async () => undefined),
      privateContext: vi.fn(async () => (text: string) => /health/i.test(text)),
      projectNames: vi.fn(async () => []),
      recentPlan: vi.fn(async () => undefined),
      demandStatus: vi.fn(async () => undefined),
      resolveHumanAnswer: vi.fn(async () => undefined),
      conversationScope: vi.fn(async () => buildPersonalScope((text) => /health/i.test(text))),
    }
    const { handleConversationMessageUseCase, conversationalAgent } = buildUseCaseWithAtlas(atlas)

    await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'como está a implementação?', ownerMessageId: 'm4' })

    expect(conversationalAgent.execute).toHaveBeenCalledWith(
      expect.objectContaining({ history: expect.not.arrayContaining([expect.objectContaining({ text: expect.stringMatching(/health/i) })]) }),
    )
    expect(conversationalAgent.execute).not.toHaveBeenCalledWith(expect.objectContaining({ history: [] }))
  })

  it('should run James under the professional project context so the runtime picks the work account', async () => {
    const atlas = {
      handle: vi.fn(async () => undefined),
      privateContext: vi.fn(async () => () => true),
      projectNames: vi.fn(async () => []),
      recentPlan: vi.fn(async () => undefined),
      demandStatus: vi.fn(async () => undefined),
      resolveHumanAnswer: vi.fn(async () => undefined),
      conversationScope: vi.fn(async () => ({ project: { slug: 'orbita', name: 'Orbita', professional: true }, ambiguous: false, isVisible: () => true })),
    }
    const { handleConversationMessageUseCase, conversationalAgent } = buildUseCaseWithAtlas(atlas)
    let contextProject: unknown
    const decide = conversationalAgent.execute.getMockImplementation()!
    conversationalAgent.execute.mockImplementation(async () => {
      contextProject = CorrelationContext.get().contextProject
      return decide()
    })

    await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'e a orbita?', ownerMessageId: 'm5' })

    expect(contextProject).toEqual({ slug: 'orbita', professional: true })
  })

  it('should stop instead of falling back to the personal account when the work account fails', async () => {
    const atlas = {
      handle: vi.fn(async () => undefined),
      privateContext: vi.fn(async () => () => true),
      projectNames: vi.fn(async () => []),
      recentPlan: vi.fn(async () => undefined),
      demandStatus: vi.fn(async () => undefined),
      resolveHumanAnswer: vi.fn(async () => undefined),
      conversationScope: vi.fn(async () => ({ project: { slug: 'orbita', name: 'Orbita', professional: true }, ambiguous: false, isVisible: () => true })),
    }
    const { handleConversationMessageUseCase, conversationalAgent } = buildUseCaseWithAtlas(atlas)
    conversationalAgent.execute.mockRejectedValueOnce(new Error('work account down'))

    const conversationReplyDTO = await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'e a orbita?', ownerMessageId: 'm6' })

    expect(conversationReplyDTO.reply).toMatch(/conta de trabalho/)
    expect(conversationalAgent.execute).toHaveBeenCalledTimes(1)
  })

  it('should hide the private history from James when the sender is not the owner', async () => {
    const atlas = { handle: vi.fn(async () => undefined), privateContext: vi.fn(async () => (text: string) => /health/i.test(text)) }
    const { handleConversationMessageUseCase, conversationalAgent } = buildUseCaseWithAtlas(atlas)

    await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'e aí?' })

    expect(conversationalAgent.execute).toHaveBeenCalledWith(expect.objectContaining({ history: [] }))
  })

  it('should throw a bad request when the message text is blank', async () => {
    const { handleConversationMessageUseCase, conversationalAgent } = buildUseCase({ action: ConversationActionEnum.REPLY, reply: 'oi' }, buildConversation())

    await expect(handleConversationMessageUseCase.execute({ ...incomingMessage, text: '   ' })).rejects.toBeInstanceOf(DomainException)
    expect(conversationalAgent.execute).not.toHaveBeenCalled()
  })

  describe('contrato de intenção com o agente real e o runtime simulado (RM-011)', () => {
    const buildWithRuntime = (run: () => Promise<unknown>, pendingPlan?: string) => {
      const built = buildUseCase({ action: ConversationActionEnum.REPLY, reply: 'não usado' }, buildConversation(pendingPlan))
      const atlas = {
        handle: vi.fn(async (_text: string, _ownerMessageId: string | undefined, _requesterId: string, turn?: { routed?: ProjectIntentEnum }) =>
          turn?.routed ? 'Plano pro Orbita · revisão 2' : undefined,
        ),
        privateContext: vi.fn(async () => () => false),
        projectNames: vi.fn(async () => ['orbita: Orbita (ORB)']),
        recentPlan: vi.fn(async () => undefined),
        demandStatus: vi.fn(async () => undefined),
        resolveHumanAnswer: vi.fn(async () => undefined),
        conversationScope: vi.fn(async () => buildPersonalScope()),
      }
      const conversationEntity = buildConversation(pendingPlan)
      built.conversationHistory.findOrCreateConversation.mockResolvedValue(conversationEntity)
      const useCase = new HandleConversationMessageUseCase(
        { run: vi.fn(<Result>(work: () => Promise<Result>) => work()), afterCommit: vi.fn() } as unknown as UnitOfWorkPort,
        built.conversationHistory as unknown as ConversationHistoryService,
        new ConversationalAgent({ run } as unknown as AgentRuntimePort),
        built.createTaskUseCase as unknown as CreateTaskUseCase,
        built.studyGuideAgent as unknown as StudyGuideAgent,
        built.mastersAdvisorAgent as unknown as MastersAdvisorAgent,
        new InboundEventService(new InboundEventInMemoryRepository()),
        atlas as unknown as AtlasService,
      )
      return { useCase, atlas, conversationEntity, createTaskUseCase: built.createTaskUseCase }
    }

    it('should send a refine with a demand code to the Atlas as a plan for the same demand', async () => {
      const run = vi.fn(async () => ({
        output: { intent: ConversationIntentEnum.REFINE, reply: 'Vou passar pro Atlas.', projectSlug: 'orbita', demandCode: 'ORB-008', note: 'Front fora' },
      }))
      const { useCase, atlas } = buildWithRuntime(run)

      const conversationReplyDTO = await useCase.execute({ ...incomingMessage, text: 'na ORB-008 deixa o front de fora', ownerMessageId: 'owner-1' })

      expect(atlas.handle).toHaveBeenLastCalledWith(
        'na ORB-008 deixa o front de fora',
        'owner-1',
        REQUESTER_ID,
        expect.objectContaining({ routed: ProjectIntentEnum.PLAN, projectSlug: 'orbita' }),
      )
      expect(conversationReplyDTO.reply).toBe('Plano pro Orbita · revisão 2')
    })

    it('should answer a project the backend does not know with a question and no effect', async () => {
      const run = vi.fn(async () => ({ output: { intent: ConversationIntentEnum.REQUEST, reply: 'Vou passar pro Atlas.', projectSlug: 'inventado' } }))
      const { useCase, atlas, createTaskUseCase, conversationEntity } = buildWithRuntime(run)

      const conversationReplyDTO = await useCase.execute({ ...incomingMessage, text: 'faz isso no inventado', ownerMessageId: 'owner-2' })

      expect(conversationReplyDTO.reply).toBe(UNKNOWN_PROJECT_REPLY)
      expect(atlas.handle).not.toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ routed: expect.anything() }),
      )
      expect(createTaskUseCase.execute).not.toHaveBeenCalled()
      expect(conversationEntity.pendingPlan).toBeUndefined()
    })

    it('should turn an output outside the contract into a question without writing a plan or a task', async () => {
      const run = vi.fn(async () => {
        throw new DomainException('run-agent-conversational', INVALID_STRUCTURED_OUTPUT, 'intent: invalid option')
      })
      const { useCase, createTaskUseCase, conversationEntity } = buildWithRuntime(run, '1. Mandar o resumo')

      const conversationReplyDTO = await useCase.execute({ ...incomingMessage, text: 'manda ver', ownerMessageId: 'owner-3' })

      expect(conversationReplyDTO.reply).toMatch(/Não consegui entender direito/)
      expect(createTaskUseCase.execute).not.toHaveBeenCalled()
      expect(conversationEntity.pendingPlan).toBe('1. Mandar o resumo')
    })
  })
})

describe('HandleConversationMessageUseCase with a document', () => {
  const document = { fileName: 'plano.pdf', text: 'Semana 1: criar API e fazer deploy' }
  const studyPlanDecision: ConversationDecisionType = {
    intent: ConversationIntentEnum.REQUEST,
    action: ConversationActionEnum.PROPOSE_PLAN,
    reply: 'Crio 1 meta e 4 tarefas de backend. Posso seguir?',
    studyPlan: true,
  }

  it('should show the document to James, keep it whole in the approved task and only cite it in the history', async () => {
    const conversationEntity = buildConversation()
    const { handleConversationMessageUseCase, conversationalAgent, createTaskUseCase, savedMessages } = buildUseCase(studyPlanDecision, conversationEntity)

    const proposal = await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'passa pro Learning Path Architect', document })

    expect(proposal.reply).toBe(studyPlanDecision.reply)
    expect(conversationalAgent.execute).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining(document.text) }))
    expect(savedMessages[0].text).toBe('passa pro Learning Path Architect\n[documento recebido: plano.pdf]')
    expect(savedMessages[0].document).toEqual(document)

    conversationalAgent.execute.mockResolvedValueOnce({
      output: { action: ConversationActionEnum.EXECUTE, reply: 'ok' },
      executionId: 'e2',
      sessionId: 's1',
      costUsd: 0,
      turns: 1,
      durationMs: 1,
    })
    await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'pode seguir' })

    const [[task]] = createTaskUseCase.execute.mock.calls as unknown as [[{ request: string }]]
    expect(parseRequestEnvelope(task.request)).toEqual({ instruction: studyPlanDecision.reply, studyPlan: true, document })
  })

  it('should use the document of the previous message when the request comes right after it', async () => {
    const conversationEntity = buildConversation()
    const { handleConversationMessageUseCase, conversationHistory } = buildUseCase(studyPlanDecision, conversationEntity)
    conversationHistory.findRecentMessages.mockResolvedValue([
      ConversationMessageEntity.create({
        conversationId: conversationEntity.id,
        role: ConversationMessageRoleEnum.REQUESTER,
        text: buildRequestEnvelope({ instruction: 'olha', document }),
      }),
    ])

    await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'cria isso tudo' })

    expect(parseRequestEnvelope(conversationEntity.pendingPlan!).document).toEqual(document)
  })

  it('should refuse a document that mentions a protected project before calling any model', async () => {
    const { handleConversationMessageUseCase, conversationalAgent } = buildUseCaseWithAtlas({
      conversationScope: vi.fn(async (text: string) => ({
        ...buildPersonalScope(),
        project: text.includes('deploy') ? { slug: 'orbita', name: 'Orbita', professional: true } : undefined,
      })),
    })

    const reply = await handleConversationMessageUseCase.execute({ ...incomingMessage, text: 'lê isso', ownerMessageId: 'm1', document })

    expect(reply.reply).toContain('projeto protegido')
    expect(conversationalAgent.execute).not.toHaveBeenCalled()
  })
})
