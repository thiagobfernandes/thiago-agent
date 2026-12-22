import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { RoadmapDocumentFsAdapter } from './roadmap-document.fs.adapter.js'

describe('RoadmapDocumentFsAdapter', () => {
  let workspace: string
  let outside: string
  const adapter = new RoadmapDocumentFsAdapter()

  beforeEach(async () => {
    workspace = await mkdtemp(path.join(os.tmpdir(), 'roadmap-ws-'))
    outside = await mkdtemp(path.join(os.tmpdir(), 'roadmap-out-'))
    await mkdir(path.join(workspace, 'docs'))
    await writeFile(path.join(workspace, 'docs/roadmap.md'), '## F\n- [ ] A')
    await writeFile(path.join(outside, 'secreto.md'), 'fora')
  })

  afterEach(async () => {
    await rm(workspace, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  })

  it('reads and writes a markdown file inside the project', async () => {
    expect(await adapter.read(workspace, 'docs/roadmap.md')).toBe('## F\n- [ ] A')
    await adapter.write(workspace, 'docs/roadmap.md', '## F\n- [x] A')
    expect(await readFile(path.join(workspace, 'docs/roadmap.md'), 'utf8')).toBe('## F\n- [x] A')
  })

  it('refuses paths that leave the project, non-markdown files and missing files', async () => {
    await symlink(path.join(outside, 'secreto.md'), path.join(workspace, 'docs/link.md'))
    for (const documentPath of ['../' + path.basename(outside) + '/secreto.md', 'docs/link.md', '.env', 'docs/nada.md', path.join(outside, 'secreto.md')])
      await expect(adapter.read(workspace, documentPath)).rejects.toThrow()
  })
})
