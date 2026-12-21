import { In, IsNull } from 'typeorm'
import { DomainException } from '../../domain/exceptions/domain.exception.js'
import { BaseRepository } from './base.repository.js'
import { TransactionalManager } from './transactions/transactional-manager.js'

type NoteType = { id: string; title: string }

class NoteOrmEntity {
  id: string
  title: string
  ownerId: string | null

  static fromModel(note: NoteType): NoteOrmEntity {
    const noteOrmEntity = new NoteOrmEntity()
    noteOrmEntity.id = note.id
    noteOrmEntity.title = note.title
    noteOrmEntity.ownerId = null
    return noteOrmEntity
  }

  toModel(): NoteType {
    return { id: this.id, title: this.title }
  }
}

class NoteTypeormRepository extends BaseRepository<NoteOrmEntity, NoteType, { status: unknown; title: unknown; ownerId: unknown }> {
  protected readonly resourceName = 'Note'
  protected readonly resourceLabel = 'Nota'
}

function buildOrmRepository() {
  const noteOrmEntity = NoteOrmEntity.fromModel({ id: 'n1', title: 'primeira' })
  return {
    save: vi.fn(async (ormEntity: NoteOrmEntity) => ormEntity),
    findAndCount: vi.fn(async () => [[noteOrmEntity], 11]),
    find: vi.fn(async () => [noteOrmEntity]),
    findOne: vi.fn(async () => null),
    findBy: vi.fn(async () => [noteOrmEntity]),
  }
}

function buildNoteRepository(ormRepository = buildOrmRepository()): NoteTypeormRepository {
  const transactionalManager = { manager: { getRepository: () => ormRepository } } as unknown as TransactionalManager
  return new NoteTypeormRepository(transactionalManager, NoteOrmEntity)
}

describe('BaseRepository', () => {
  it('should convert with fromModel and toModel when saving', async () => {
    const ormRepository = buildOrmRepository()

    const note = await buildNoteRepository(ormRepository).save({ id: 'n2', title: 'nova' })

    expect(ormRepository.save.mock.calls[0][0]).toBeInstanceOf(NoteOrmEntity)
    expect(note).toEqual({ id: 'n2', title: 'nova' })
  })

  it('should translate filter, business rules, search, includes and pagination when finding many', async () => {
    const ormRepository = buildOrmRepository()

    const [notes, count] = await buildNoteRepository(ormRepository).findMany({
      page: 3,
      pageSize: 5,
      filter: { status: ['OPEN', 'DONE'] },
      businessRulesFilter: { ownerId: null },
      search: { title: 'pri' },
      includes: ['owner', 'owner.team'],
      order: { title: 'ASC' },
    })

    expect(ormRepository.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 10,
        take: 5,
        relations: { owner: { team: true } },
        order: { title: 'ASC' },
        where: [{ title: expect.objectContaining({ _type: 'ilike', _value: '%pri%' }), status: In(['OPEN', 'DONE']), ownerId: IsNull() }],
      }),
    )
    expect(notes).toEqual([{ id: 'n1', title: 'primeira' }])
    expect(count).toBe(11)
  })

  it('should not paginate when unPaginated is set', async () => {
    const ormRepository = buildOrmRepository()

    await buildNoteRepository(ormRepository).findMany({ page: 2, pageSize: 5, unPaginated: true })

    expect(ormRepository.findAndCount).toHaveBeenCalledWith(expect.not.objectContaining({ skip: expect.anything() }))
  })

  it('should throw a not found DomainException when the entity does not exist', async () => {
    await expect(buildNoteRepository().findOneById('missing')).rejects.toThrow(DomainException)
  })

  it('should list the missing ids when asserting existence', async () => {
    await expect(buildNoteRepository().assertEveryExistsByIds(['n1', 'n9'])).rejects.toMatchObject({ detail: 'ids n9 not found' })
  })
})
