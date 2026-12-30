import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import type { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { IdeaEntity } from '../../domain/entities/idea.entity.js'
import { IdeaOrmEntity } from './idea.orm-entity.js'
import { IdeaTypeormRepository } from './idea.typeorm.repository.js'

function buildRepository(ormRepository: Record<string, unknown>): IdeaTypeormRepository {
  return new IdeaTypeormRepository({ manager: { getRepository: () => ormRepository } } as unknown as TransactionalManager)
}

describe('IdeaTypeormRepository', () => {
  it('should return 1 when the requester has no ideas yet', async () => {
    const ormRepository = { maximum: vi.fn(async () => null) }

    const nextNumber = await buildRepository(ormRepository).findNextNumber('owner')

    expect(nextNumber).toBe(1)
    expect(ormRepository.maximum).toHaveBeenCalledWith('number', { requesterId: 'owner' })
  })

  it('should return the next number after the highest one when the requester already has ideas', async () => {
    const nextNumber = await buildRepository({ maximum: vi.fn(async () => 4) }).findNextNumber('owner')

    expect(nextNumber).toBe(5)
  })

  it('should filter by requester and number when finding by number', async () => {
    const ideaOrmEntity = IdeaOrmEntity.fromModel(IdeaEntity.create({ requesterId: 'owner', number: 2, title: 't', summary: 's', content: 'c' }))
    const ormRepository = { findOne: vi.fn(async () => ideaOrmEntity) }

    const ideaEntity = await buildRepository(ormRepository).findByNumber('owner', 2)

    expect(ormRepository.findOne).toHaveBeenCalledWith({ where: { requesterId: 'owner', number: 2 } })
    expect(ideaEntity.number).toBe(2)
  })

  it('should throw not found when the requester has no idea with the number', async () => {
    await expect(buildRepository({ findOne: vi.fn(async () => null) }).findByNumber('owner', 9)).rejects.toBeInstanceOf(DomainException)
  })
})
