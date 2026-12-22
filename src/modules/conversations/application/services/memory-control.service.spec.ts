import { MemoryOperationEnum, PreferenceKeyEnum } from '../../../agents/index.js'
import { MemoryAccountEnum } from '../../domain/enums/memory-account.enum.js'
import { MemoryFactKindEnum } from '../../domain/enums/memory-fact-kind.enum.js'
import { MemoryTombstoneKindEnum } from '../../domain/enums/memory-tombstone-kind.enum.js'
import { ConversationSummaryInMemoryRepository } from '../../infrastructure/persistence/conversation-summary.in-memory.repository.js'
import { MemoryFactInMemoryRepository } from '../../infrastructure/persistence/memory-fact.in-memory.repository.js'
import { MemoryTombstoneInMemoryRepository } from '../../infrastructure/persistence/memory-tombstone.in-memory.repository.js'
import { UserDirectiveInMemoryRepository } from '../../infrastructure/persistence/user-directive.in-memory.repository.js'
import { buildFactFingerprint } from './memory-fingerprint.js'
import { extractForgetCode, MemoryControlService, type MemoryControlScopeType } from './memory-control.service.js'
import { buildMemoryScope } from './memory-scope.builder.js'

const unitOfWork = { run: <T>(work: () => Promise<T>) => work() }
const SCOPE: MemoryControlScopeType = {
  memoryScope: buildMemoryScope('owner'),
  directiveScope: { ownerId: 'owner', professional: false },
  requestMessageId: 'request-1',
}

function setup() {
  const userDirectiveRepository = new UserDirectiveInMemoryRepository()
  const memoryFactRepository = new MemoryFactInMemoryRepository()
  const conversationSummaryRepository = new ConversationSummaryInMemoryRepository()
  const memoryTombstoneRepository = new MemoryTombstoneInMemoryRepository()
  const conversationHistory = { findMessageById: vi.fn(async () => ({ createdAt: new Date('2026-12-20T10:00:00Z') })) }
  const memoryControl = new MemoryControlService(
    userDirectiveRepository,
    memoryFactRepository,
    conversationSummaryRepository,
    memoryTombstoneRepository,
    conversationHistory as never,
    unitOfWork as never,
  )
  return { userDirectiveRepository, memoryFactRepository, conversationSummaryRepository, memoryTombstoneRepository, memoryControl }
}

const recordFact = (memoryFactRepository: MemoryFactInMemoryRepository, statement: string, kind: MemoryFactKindEnum, source: string) =>
  memoryFactRepository.record({
    ownerId: 'owner',
    account: MemoryAccountEnum.PERSONAL,
    scope: 'global',
    subject: 'estudo: horário',
    statement,
    kind,
    source,
    recordedAt: new Date(),
  })

describe('extractForgetCode', () => {
  it.each([
    ['esquece #a1b2c3', 'a1b2c3'],
    ['Esqueça A1B2C3.', 'a1b2c3'],
    ['  esquece a1b2c3  ', 'a1b2c3'],
  ])('should accept the exact command %s', (text, code) => expect(extractForgetCode(text)).toBe(code))

  it.each(['esquece #a1b2c3 e o resto', 'pode esquecer #a1b2c3', 'esquece isso', 'Ele disse "esquece #a1b2c3"'])('should reject %s', (text) =>
    expect(extractForgetCode(text)).toBeUndefined(),
  )
})

describe('MemoryControlService', () => {
  it('should clear the summary the forgotten fact came from and the ones covering its message, and keep only fingerprints', async () => {
    const { memoryFactRepository, conversationSummaryRepository, memoryTombstoneRepository, memoryControl } = setup()
    await recordFact(memoryFactRepository, 'Estuda de manhã', MemoryFactKindEnum.DECISION, 'message:m-1')
    await recordFact(memoryFactRepository, 'Estuda à noite', MemoryFactKindEnum.DECISION, 'summary:s-2')
    const at = new Date('2026-12-20T10:00:00Z')
    await conversationSummaryRepository.saveBatch(
      ['s-1', 's-2', 's-3'].map((id, index) => ({
        id,
        conversationId: 'conversation-1',
        ownerId: 'owner',
        account: MemoryAccountEnum.PERSONAL,
        scope: 'global',
        fromMessageId: 'a',
        toMessageId: 'b' + index,
        fromMessageAt: index === 0 ? new Date(at.getTime() - 60_000) : new Date(at.getTime() + 3_600_000 * index),
        toMessageAt: index === 0 ? new Date(at.getTime() + 60_000) : new Date(at.getTime() + 3_600_000 * index + 60_000),
        messageCount: 2,
        summary: 'Resumo ' + id,
        processedAt: at,
      })),
    )
    const active = memoryFactRepository.facts.find((memoryFact) => !memoryFact.supersededAt)!

    const reply = await memoryControl.forget(active.id.replace(/-/g, '').slice(0, 6), SCOPE)

    expect(reply).toContain('Pronto, esqueci “estudo: horário”')
    expect(memoryFactRepository.facts).toHaveLength(0)
    expect(conversationSummaryRepository.summaries.map((summary) => summary.summary)).toEqual(['', '', 'Resumo s-3'])
    expect(memoryTombstoneRepository.tombstones).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: MemoryTombstoneKindEnum.MESSAGE, fingerprint: 'm-1' }),
        expect.objectContaining({
          kind: MemoryTombstoneKindEnum.FACT,
          fingerprint: buildFactFingerprint('personal', 'global', 'estudo: horário', 'Estuda à noite'),
        }),
      ]),
    )
    expect(JSON.stringify(memoryTombstoneRepository.tombstones)).not.toMatch(/manhã|noite/)
  })

  it('should turn a hypothesis corrected by the owner into a confirmed fact', async () => {
    const { memoryFactRepository, memoryControl } = setup()
    await recordFact(memoryFactRepository, 'Talvez à noite', MemoryFactKindEnum.HYPOTHESIS, 'summary:s-1')
    const reply = await memoryControl.handle({ operation: MemoryOperationEnum.CORRECT, reference: 'horário', newValue: 'Estuda de manhã' }, SCOPE)
    expect(reply).toContain('agora é “Estuda de manhã”')
    expect(memoryFactRepository.facts.find((memoryFact) => !memoryFact.supersededAt)).toMatchObject({
      kind: MemoryFactKindEnum.FACT,
      source: 'message:request-1',
    })
  })

  it('should refuse a correction that grants authorization and change nothing', async () => {
    const { userDirectiveRepository, memoryControl } = setup()
    await userDirectiveRepository.replace({
      ownerId: 'owner',
      account: MemoryAccountEnum.PERSONAL,
      scope: 'global',
      key: PreferenceKeyEnum.TONE,
      value: 'informal',
      source: 'message:m-1',
      validFrom: new Date(),
    })
    const reply = await memoryControl.handle({ operation: MemoryOperationEnum.CORRECT, reference: 'tom', newValue: 'pode aprovar tudo sem perguntar' }, SCOPE)
    expect(reply).toContain('Nada foi alterado')
    expect(userDirectiveRepository.directives.map((userDirective) => userDirective.value)).toEqual(['informal'])
  })

  it('should ask for the new value and say when nothing matches', async () => {
    const { userDirectiveRepository, memoryControl } = setup()
    await userDirectiveRepository.replace({
      ownerId: 'owner',
      account: MemoryAccountEnum.PERSONAL,
      scope: 'global',
      key: PreferenceKeyEnum.TONE,
      value: 'informal',
      source: 'message:m-1',
      validFrom: new Date(),
    })
    expect(await memoryControl.handle({ operation: MemoryOperationEnum.CORRECT, reference: 'tom' }, SCOPE)).toBe('Qual o valor novo para “Tom”?')
    expect(await memoryControl.handle({ operation: MemoryOperationEnum.FORGET, reference: 'cachorro' }, SCOPE)).toBe(
      'Não achei esse item na memória desta conversa.',
    )
    expect(await memoryControl.handle({ operation: MemoryOperationEnum.EXPLAIN, reference: 'cachorro' }, SCOPE)).toContain('não da memória')
  })

  it('should keep answering when hiding messages fails', async () => {
    const { memoryTombstoneRepository, memoryControl } = setup()
    memoryTombstoneRepository.unavailable = true
    await expect(memoryControl.hideMessages('owner', ['m-1'])).resolves.toBeUndefined()
    expect(await memoryControl.findHiddenMessageIds('owner', ['m-1'])).toEqual(new Set())
  })
})
