import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { ExceptionStatusEnum } from '../../../shared/domain/enums/exception-status.enum.js'
import { KnowledgeMarkdownLibraryAdapter } from './knowledge-markdown.library.adapter.js'

describe('KnowledgeMarkdownLibraryAdapter', () => {
  let libraryPath: string

  beforeEach(async () => {
    libraryPath = await mkdtemp(path.join(tmpdir(), 'knowledge-'))
    vi.stubEnv('KNOWLEDGE_PATH', libraryPath)
    await mkdir(path.join(libraryPath, 'skills/debugging'), { recursive: true })
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(libraryPath, { recursive: true, force: true })
  })

  it('should read the current content of the file on every call', async () => {
    const filePath = path.join(libraryPath, 'skills/review.md')
    const knowledgeLibrary = new KnowledgeMarkdownLibraryAdapter()
    await writeFile(filePath, '# Antes\n')
    const firstKnowledge = await knowledgeLibrary.findOneById('skills/review')
    await writeFile(filePath, '# Depois\n')

    const secondKnowledge = await knowledgeLibrary.findOneById('skills/review')

    expect(firstKnowledge).toEqual({ id: 'skills/review', content: '# Antes' })
    expect(secondKnowledge).toEqual({ id: 'skills/review', content: '# Depois' })
  })

  it('should read SKILL.md without the frontmatter when the id points to a folder', async () => {
    await writeFile(path.join(libraryPath, 'skills/debugging/SKILL.md'), '---\nname: debugging\n---\n\n# Depuração\n\n---\n\nFim\n')

    const knowledge = await new KnowledgeMarkdownLibraryAdapter().findOneById('skills/debugging')

    expect(knowledge?.content).toBe('# Depuração\n\n---\n\nFim')
  })

  it('should return undefined when the file does not exist', async () => {
    await expect(new KnowledgeMarkdownLibraryAdapter().findOneById('global/missing')).resolves.toBeUndefined()
  })

  it('should fail when the file has no content', async () => {
    await writeFile(path.join(libraryPath, 'skills/empty.md'), '---\nname: empty\n---\n')

    await expect(new KnowledgeMarkdownLibraryAdapter().findOneById('skills/empty')).rejects.toMatchObject({ status: ExceptionStatusEnum.UNPROCESSABLE })
  })
})
