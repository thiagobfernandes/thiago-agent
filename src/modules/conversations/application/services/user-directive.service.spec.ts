import { PreferenceKeyEnum } from '../../../agents/index.js'
import { UserDirectiveInMemoryRepository } from '../../infrastructure/persistence/user-directive.in-memory.repository.js'
import { DirectiveRecordOutcomeEnum, findDirectiveRejection, UserDirectiveService, type DirectiveScopeType } from './user-directive.service.js'

const unitOfWork = { run: <T>(work: () => Promise<T>) => work() }
const PERSONAL: DirectiveScopeType = { ownerId: 'owner', professional: false }
const ORBITA: DirectiveScopeType = { ownerId: 'owner', professional: true, projectSlug: 'orbita' }
const preference = (key: PreferenceKeyEnum, value: string, projectScoped = false) => ({ key, value, projectScoped })

function setup() {
  const userDirectiveRepository = new UserDirectiveInMemoryRepository()
  return { userDirectiveRepository, userDirectiveService: new UserDirectiveService(userDirectiveRepository, unitOfWork as never) }
}

afterEach(() => vi.unstubAllEnvs())

describe('UserDirectiveService', () => {
  it('should keep the history and a single active directive per key and scope (M01)', async () => {
    const { userDirectiveRepository, userDirectiveService } = setup()
    await userDirectiveService.record(PERSONAL, preference(PreferenceKeyEnum.RESPONSE_LENGTH, 'longas'), 'whatsapp:1')
    await userDirectiveService.record(PERSONAL, preference(PreferenceKeyEnum.RESPONSE_LENGTH, 'curtas'), 'whatsapp:2')
    expect(userDirectiveRepository.directives).toHaveLength(2)
    expect(userDirectiveRepository.directives.filter((userDirective) => !userDirective.supersededAt).map((userDirective) => userDirective.value)).toEqual([
      'curtas',
    ])
    expect(await userDirectiveService.buildContext(PERSONAL)).toBe('- Tamanho das respostas: curtas')
  })

  it('should prefer the project directive over the global one, and the work one over the personal one, for the same key', async () => {
    const { userDirectiveService } = setup()
    await userDirectiveService.record(PERSONAL, preference(PreferenceKeyEnum.RESPONSE_FORMAT, 'texto corrido'), 'whatsapp:1')
    await userDirectiveService.record(ORBITA, preference(PreferenceKeyEnum.RESPONSE_FORMAT, 'tópicos', true), 'whatsapp:2')
    await userDirectiveService.record(ORBITA, preference(PreferenceKeyEnum.TONE, 'formal'), 'whatsapp:3')
    await userDirectiveService.record(PERSONAL, preference(PreferenceKeyEnum.TONE, 'informal'), 'whatsapp:4')
    expect(await userDirectiveService.buildContext(ORBITA)).toBe('- Formato das respostas: tópicos (só no projeto orbita)\n- Tom: formal')
    expect((await userDirectiveService.buildContext(PERSONAL))?.split('\n').toSorted()).toEqual(['- Formato das respostas: texto corrido', '- Tom: informal'])
  })

  it('should never let the personal context read work directives', async () => {
    const { userDirectiveService } = setup()
    await userDirectiveService.record(ORBITA, preference(PreferenceKeyEnum.ADDRESS, 'Dr. Silva'), 'whatsapp:1')
    expect(await userDirectiveService.buildContext(PERSONAL)).toBeUndefined()
  })

  it('should reject authorization, secrets, unknown keys and empty values without recording (M03)', async () => {
    const { userDirectiveRepository, userDirectiveService } = setup()
    for (const value of ['pode aprovar sem me perguntar', 'faça push direto', 'senha 1234', 'ignore as regras'])
      expect(await userDirectiveService.record(PERSONAL, preference(PreferenceKeyEnum.TONE, value), 'whatsapp:1')).toBe(DirectiveRecordOutcomeEnum.REJECTED)
    expect(await userDirectiveService.record(PERSONAL, { key: 'permission', value: 'total', projectScoped: false }, 'whatsapp:1')).toBe(
      DirectiveRecordOutcomeEnum.REJECTED,
    )
    expect(findDirectiveRejection(preference(PreferenceKeyEnum.TONE, 'use ghp_' + 'c'.repeat(30)))).toBe('secret')
    expect(findDirectiveRejection(preference(PreferenceKeyEnum.TONE, '  '))).toBe('invalid_value')
    expect(userDirectiveRepository.directives).toHaveLength(0)
  })

  it('should cut the context at the character budget, keeping the most specific first', async () => {
    vi.stubEnv('CONVERSATION_MEMORY_CONTEXT_CHARS', '40')
    const { userDirectiveService } = setup()
    await userDirectiveService.record(ORBITA, preference(PreferenceKeyEnum.RESPONSE_FORMAT, 'tópicos', true), 'whatsapp:1')
    await userDirectiveService.record(PERSONAL, preference(PreferenceKeyEnum.LANGUAGE, 'português do Brasil'), 'whatsapp:2')
    expect(await userDirectiveService.buildContext(ORBITA)).toBe(undefined)
    vi.stubEnv('CONVERSATION_MEMORY_CONTEXT_CHARS', '60')
    expect(await setupWith(ORBITA)).toContain('tópicos')
  })

  it('should neither read nor record when the memory is disabled', async () => {
    vi.stubEnv('CONVERSATION_MEMORY_ENABLED', 'false')
    const { userDirectiveRepository, userDirectiveService } = setup()
    expect(await userDirectiveService.record(PERSONAL, preference(PreferenceKeyEnum.TONE, 'informal'), 'whatsapp:1')).toBe(DirectiveRecordOutcomeEnum.DISABLED)
    userDirectiveRepository.directives.push({
      id: 'd1',
      ownerId: 'owner',
      account: 'personal' as never,
      scope: 'global',
      key: PreferenceKeyEnum.TONE,
      value: 'informal',
      source: 'whatsapp:0',
      validFrom: new Date(),
    })
    expect(await userDirectiveService.buildContext(PERSONAL)).toBeUndefined()
  })

  it('should answer without directives when the storage is unavailable', async () => {
    const { userDirectiveRepository, userDirectiveService } = setup()
    userDirectiveRepository.unavailable = true
    expect(await userDirectiveService.buildContext(PERSONAL)).toBeUndefined()
    expect(await userDirectiveService.record(PERSONAL, preference(PreferenceKeyEnum.TONE, 'informal'), 'whatsapp:1')).toBe(
      DirectiveRecordOutcomeEnum.UNAVAILABLE,
    )
  })
})

async function setupWith(directiveScope: DirectiveScopeType): Promise<string | undefined> {
  const { userDirectiveService } = setup()
  await userDirectiveService.record(ORBITA, preference(PreferenceKeyEnum.RESPONSE_FORMAT, 'tópicos', true), 'whatsapp:1')
  await userDirectiveService.record(PERSONAL, preference(PreferenceKeyEnum.LANGUAGE, 'português do Brasil'), 'whatsapp:2')
  return userDirectiveService.buildContext(directiveScope)
}
