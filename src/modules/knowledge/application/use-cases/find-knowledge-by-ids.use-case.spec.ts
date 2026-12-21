import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { KnowledgeLibraryPort } from '../../domain/ports/knowledge-library.port.js'
import { FindKnowledgeByIdsUseCase } from './find-knowledge-by-ids.use-case.js'

function buildUseCase(existingIds: string[]) {
  const findOneById = vi.fn(async (id: string) => (existingIds.includes(id) ? { id, content: `conteúdo de ${id}` } : undefined))
  return { findOneById, findKnowledgeByIdsUseCase: new FindKnowledgeByIdsUseCase({ findOneById } satisfies KnowledgeLibraryPort) }
}

describe('FindKnowledgeByIdsUseCase', () => {
  it('should load only the requested knowledge, once each and in the requested order', async () => {
    const { findKnowledgeByIdsUseCase, findOneById } = buildUseCase(['global/security', 'engineering/solid', 'engineering/testing'])

    const knowledgeOutputDTOs = await findKnowledgeByIdsUseCase.execute(['engineering/solid', 'global/security', 'engineering/solid'])

    expect(knowledgeOutputDTOs.map((knowledgeOutputDTO) => knowledgeOutputDTO.id)).toEqual(['engineering/solid', 'global/security'])
    expect(findOneById).toHaveBeenCalledTimes(2)
  })

  it('should report every missing id when some knowledge does not exist', async () => {
    const { findKnowledgeByIdsUseCase } = buildUseCase(['global/security'])

    const execution = findKnowledgeByIdsUseCase.execute(['global/security', 'global/missing', 'skills/unknown'])

    await expect(execution).rejects.toMatchObject({ status: ExceptionStatusEnum.NOT_FOUND, detail: 'knowledge not found: global/missing, skills/unknown' })
  })

  it.each(['../.env', 'global/../../.env', '/etc/passwd', 'global/security.md', 'security', 'Global/Security', 'global//security', ''])(
    "should reject the id '%s' before touching the library",
    async (knowledgeId) => {
      const { findKnowledgeByIdsUseCase, findOneById } = buildUseCase([])

      await expect(findKnowledgeByIdsUseCase.execute([knowledgeId])).rejects.toMatchObject({ status: ExceptionStatusEnum.BAD_REQUEST })

      expect(findOneById).not.toHaveBeenCalled()
    },
  )
})
