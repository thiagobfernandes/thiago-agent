import { CorrelationContext } from '../../../../shared/observability/context/correlation-context.js'
import { ConversationMessageEntity } from '../../domain/entities/conversation-message.entity.js'
import { ConversationMessageRoleEnum } from '../../domain/enums/conversation-message-role.enum.js'
import type { ConversationSummaryMarkerType } from '../../domain/types/conversation-summary.type.js'
import { ConversationSummaryInMemoryRepository } from '../../infrastructure/persistence/conversation-summary.in-memory.repository.js'
import { MemoryTombstoneInMemoryRepository } from '../../infrastructure/persistence/memory-tombstone.in-memory.repository.js'
import { MemoryFactInMemoryRepository } from '../../infrastructure/persistence/memory-fact.in-memory.repository.js'
import { ConversationSummaryService, type MemoryScopeResolverType } from './conversation-summary.service.js'
import { buildMemoryScope } from './memory-scope.builder.js'
import { ProjectMemoryService } from './project-memory.service.js'

const unitOfWork = { run: <T>(work: () => Promise<T>) => work() }
const ORBITA = { slug: 'orbita', name: 'Orbita', professional: true }

function buildMessages(count: number, contextProject?: string): ConversationMessageEntity[] {
  return Array.from({ length: count }, (_, index) =>
    ConversationMessageEntity.create({
      conversationId: 'conversation-1',
      role: index % 2 ? ConversationMessageRoleEnum.ASSISTANT : ConversationMessageRoleEnum.REQUESTER,
      text: 'mensagem ' + index,
      contextProject,
    }),
  )
}

const resolveScope: MemoryScopeResolverType = async (contextProject) =>
  contextProject === 'orbita'
    ? { memoryScope: buildMemoryScope('owner', ORBITA), isVisible: (_text, messageProject) => messageProject === 'orbita' }
    : contextProject
      ? undefined
      : { memoryScope: buildMemoryScope('owner'), isVisible: (_text, messageProject) => !messageProject }

function setup(messages: ConversationMessageEntity[]) {
  const conversationSummaryRepository = new ConversationSummaryInMemoryRepository()
  const memoryFactRepository = new MemoryFactInMemoryRepository()
  const conversationHistory = {
    findMessagesAfter: async (_conversationId: string, marker: ConversationSummaryMarkerType | undefined, limit: number) => {
      const markerIndex = marker ? messages.findIndex((message) => message.id === marker.toMessageId) : -1
      return messages.slice(markerIndex + 1, markerIndex + 1 + limit)
    },
  }
  const summarizer = {
    execute: vi.fn(async () => ({
      output: {
        summary: 'Resumo.',
        facts: [{ subject: 'Orbita: banco', statement: 'Usar Postgres', kind: 'decision' as const, confirmedByOwner: true }],
      },
    })),
    contexts: [] as unknown[],
  }
  summarizer.execute.mockImplementation(async () => {
    summarizer.contexts.push(CorrelationContext.get().contextProject)
    return {
      output: { summary: 'Resumo.', facts: [{ subject: 'Orbita: banco', statement: 'Usar Postgres', kind: 'decision' as const, confirmedByOwner: true }] },
    }
  })
  const memoryTombstoneRepository = new MemoryTombstoneInMemoryRepository()
  const projectMemory = new ProjectMemoryService(memoryFactRepository, conversationSummaryRepository, unitOfWork as never, memoryTombstoneRepository)
  const buildService = () =>
    new ConversationSummaryService(
      conversationHistory as never,
      summarizer as never,
      conversationSummaryRepository,
      projectMemory,
      unitOfWork as never,
      memoryTombstoneRepository,
    )
  return { conversationSummaryRepository, memoryFactRepository, memoryTombstoneRepository, summarizer, buildService }
}

const request = { conversationId: 'conversation-1', ownerId: 'owner', resolveScope }

describe('ConversationSummaryService', () => {
  it('should wait until at least the trigger number of messages has left the window', async () => {
    const { buildService, summarizer } = setup(buildMessages(29))
    expect(await buildService().summarizeIfDue(request)).toBe(0)
    expect(summarizer.execute).not.toHaveBeenCalled()
  })

  it('should record one summary and its facts once when two processes summarize the same interval (M05)', async () => {
    const { buildService, conversationSummaryRepository, memoryFactRepository, summarizer } = setup(buildMessages(30, 'orbita'))
    const results = await Promise.all([buildService().summarizeIfDue(request), buildService().summarizeIfDue(request)])
    expect(results.toSorted((first, second) => first - second)).toEqual([0, 1])
    expect(summarizer.execute).toHaveBeenCalledTimes(2)
    expect(conversationSummaryRepository.summaries).toHaveLength(1)
    expect(memoryFactRepository.facts).toHaveLength(1)
    expect(memoryFactRepository.facts[0]).toMatchObject({ account: 'work', scope: 'project:orbita', subject: 'orbita: banco' })
    expect(summarizer.contexts[0]).toEqual({ slug: 'orbita', professional: true })
  })

  it('should save nothing when the summarizer fails, so the same interval is tried again later', async () => {
    const { buildService, conversationSummaryRepository, summarizer } = setup(buildMessages(30))
    summarizer.execute.mockRejectedValueOnce(new Error('modelo fora do ar'))
    await expect(buildService().summarizeIfDue(request)).rejects.toThrow('modelo fora do ar')
    expect(conversationSummaryRepository.summaries).toHaveLength(0)
    expect(await buildService().summarizeIfDue(request)).toBe(1)
  })

  it('should only mark the interval when none of its messages is visible in a known scope', async () => {
    const { buildService, conversationSummaryRepository, summarizer } = setup(buildMessages(30, 'projeto-removido'))
    expect(await buildService().summarizeIfDue(request)).toBe(1)
    expect(summarizer.execute).not.toHaveBeenCalled()
    expect(conversationSummaryRepository.summaries[0]).toMatchObject({ summary: '', scope: 'global' })
    expect(await conversationSummaryRepository.findLatest('conversation-1', buildMemoryScope('owner').account, 'global')).toBeUndefined()
  })

  it('should run in the background one batch at a time and never throw to the caller', async () => {
    const { buildService, summarizer } = setup(buildMessages(30))
    summarizer.execute.mockRejectedValueOnce(new Error('modelo fora do ar'))
    const conversationSummaryService = buildService()
    conversationSummaryService.schedule(request)
    conversationSummaryService.schedule(request)
    await conversationSummaryService.whenIdle()
    expect(summarizer.execute).toHaveBeenCalledTimes(1)
  })
})
