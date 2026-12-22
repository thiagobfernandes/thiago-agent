import { DataSource } from 'typeorm'
import type { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { MemoryAccountEnum } from '../../domain/enums/memory-account.enum.js'
import { UserDirectiveOrmEntity } from './user-directive.orm-entity.js'
import { UserDirectiveTypeormRepository } from './user-directive.typeorm.repository.js'

// Só roda com um Postgres descartável: TEST_DATABASE_URL=postgres://... npx vitest run <este arquivo>.
describe.skipIf(!process.env.TEST_DATABASE_URL)('UserDirectiveTypeormRepository (Postgres)', () => {
  let dataSource: DataSource
  let userDirectiveRepository: UserDirectiveTypeormRepository
  const buildDirective = (ownerId: string, value: string, scope = 'global') => ({
    ownerId,
    account: MemoryAccountEnum.PERSONAL,
    scope,
    key: 'response_length',
    value,
    source: 'whatsapp:' + crypto.randomUUID(),
    validFrom: new Date(),
  })

  beforeAll(async () => {
    dataSource = await new DataSource({
      type: 'postgres',
      url: process.env.TEST_DATABASE_URL,
      entities: [UserDirectiveOrmEntity],
      synchronize: true,
    }).initialize()
    userDirectiveRepository = new UserDirectiveTypeormRepository({ manager: dataSource.manager } as unknown as TransactionalManager)
  })
  afterAll(async () => dataSource?.destroy())

  it('should supersede the previous directive and keep only the new one active (M01)', async () => {
    const ownerId = crypto.randomUUID()
    const longer = await userDirectiveRepository.replace(buildDirective(ownerId, 'longas'))
    const shorter = await userDirectiveRepository.replace(buildDirective(ownerId, 'curtas'))
    const active = await userDirectiveRepository.findActive(ownerId, [MemoryAccountEnum.PERSONAL], ['global'])
    expect(active.map((userDirective) => userDirective.value)).toEqual(['curtas'])
    const stored = await dataSource.getRepository(UserDirectiveOrmEntity).findOneByOrFail({ id: longer.id })
    expect(stored.supersededById).toBe(shorter.id)
  })

  it('should keep project and global directives apart and reject a second active row for the same slot', async () => {
    const ownerId = crypto.randomUUID()
    await userDirectiveRepository.replace(buildDirective(ownerId, 'curtas'))
    await userDirectiveRepository.replace(buildDirective(ownerId, 'longas', 'project:orbita'))
    expect(await userDirectiveRepository.findActive(ownerId, [MemoryAccountEnum.PERSONAL], ['global', 'project:orbita'])).toHaveLength(2)
    const duplicate = UserDirectiveOrmEntity.fromModel({ ...buildDirective(ownerId, 'médias'), id: crypto.randomUUID() })
    await expect(dataSource.getRepository(UserDirectiveOrmEntity).insert(duplicate)).rejects.toThrow(/idx_user_directives_owner_id_account_scope_key/)
  })

  it('should delete every version of a preference key in the scope and leave the others', async () => {
    const ownerId = crypto.randomUUID()
    await userDirectiveRepository.replace(buildDirective(ownerId, 'longas'))
    await userDirectiveRepository.replace(buildDirective(ownerId, 'curtas'))
    await userDirectiveRepository.replace(buildDirective(ownerId, 'médias', 'project:orbita'))
    const deleted = await userDirectiveRepository.deleteSlot(ownerId, MemoryAccountEnum.PERSONAL, 'global', 'response_length')
    expect(deleted.map((userDirective) => userDirective.value).toSorted()).toEqual(['curtas', 'longas'])
    expect(await userDirectiveRepository.findActive(ownerId, [MemoryAccountEnum.PERSONAL], ['global', 'project:orbita'])).toHaveLength(1)
  })
})
