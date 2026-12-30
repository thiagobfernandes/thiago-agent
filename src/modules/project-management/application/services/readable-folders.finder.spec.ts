import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { ProjectEntity } from '../../domain/entities/project.entity.js'
import { ProjectCategoryEnum } from '../../domain/enums/project-category.enum.js'
import { findReadableFolders } from './readable-folders.finder.js'

describe('findReadableFolders', () => {
  let home: string
  const buildProject = (slug: string, category: ProjectCategoryEnum, settings: Record<string, unknown> = {}) =>
    ({ slug, category, settings, workspacePath: path.join(home, 'dev', slug) }) as unknown as ProjectEntity

  beforeEach(async () => {
    home = await mkdtemp(path.join(tmpdir(), 'nous-home-'))
    for (const folder of ['.ssh', 'Downloads', 'work-backups', 'dev/orbita', 'dev/outro', 'dev/work', 'dev/secreto', 'dev/a(b)'])
      await mkdir(path.join(home, folder), { recursive: true })
    await writeFile(path.join(home, 'dev', 'login.txt'), '')
    await symlink(path.join(home, 'dev/work'), path.join(home, 'atalho'))
  })

  afterEach(() => rm(home, { recursive: true, force: true }))

  it('should list the normal folders and leave hidden, loose, linked and restricted ones out', async () => {
    const own = buildProject('orbita', ProjectCategoryEnum.PERSONAL)
    const projects = [
      own,
      buildProject('work', ProjectCategoryEnum.PROFESSIONAL),
      buildProject('secreto', ProjectCategoryEnum.PERSONAL, { confidential: true }),
    ]

    const folders = await findReadableFolders(own, projects, home)

    expect(folders.sort()).toEqual(['Downloads', 'dev/orbita', 'dev/outro'].map((folder) => path.join(home, folder)).sort())
  })

  it('should give a professional project nothing beyond its own folder', async () => {
    const work = buildProject('work', ProjectCategoryEnum.PROFESSIONAL)

    expect(await findReadableFolders(work, [work], home)).toEqual([])
  })
})
