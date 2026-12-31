import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { saveGeneratedImage, shareImageWithWorkspace, WORKSPACE_IMAGES_DIRECTORY } from './codex-local.runtime.js'

describe('saveGeneratedImage', () => {
  const directory = path.join(mkdtempSync(path.join(tmpdir(), 'codex-images-')), 'execucao')

  it('should copy the image when Codex reports the saved path', async () => {
    const source = path.join(tmpdir(), `codex-source-${Date.now()}.webp`)
    writeFileSync(source, 'webp')

    const saved = await saveGeneratedImage({ savedPath: source }, directory, 1)

    expect(saved).toBe(path.join(directory, 'imagem-1.webp'))
    expect(readFileSync(saved!, 'utf8')).toBe('webp')
  })

  it('should write the inline base64 content as a private png when there is no saved path', async () => {
    const saved = await saveGeneratedImage({ result: Buffer.from('png').toString('base64') }, directory, 2)

    expect(saved).toBe(path.join(directory, 'imagem-2.png'))
    expect(readFileSync(saved!, 'utf8')).toBe('png')
    expect(statSync(saved!).mode & 0o777).toBe(0o600)
  })

  it('should save nothing when the item has no image', async () => {
    expect(await saveGeneratedImage({}, directory, 3)).toBeUndefined()
  })
})

describe('shareImageWithWorkspace', () => {
  function buildWorktree() {
    const root = mkdtempSync(path.join(tmpdir(), 'codex-share-'))
    const repository = path.join(root, 'repo')
    const worktree = path.join(root, 'worktree')
    const git = (...args: string[]) => execFileSync('git', ['-C', repository, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args])
    mkdirSync(repository)
    git('init', '-q')
    git('commit', '-q', '--allow-empty', '-m', 'base')
    git('worktree', 'add', '-q', worktree)
    const saved = path.join(root, 'imagem-1.png')
    writeFileSync(saved, 'png')
    return { repository, worktree, saved }
  }

  it('should copy the image with the name the model knows and keep it out of git when the workspace is a worktree', async () => {
    const { worktree, saved } = buildWorktree()

    const shared = await shareImageWithWorkspace(saved, '/codex/generated_images/s/exec-1.png', worktree)

    expect(shared).toBe(path.join(worktree, WORKSPACE_IMAGES_DIRECTORY, 'exec-1.png'))
    expect(readFileSync(shared!, 'utf8')).toBe('png')
    expect(execFileSync('git', ['-C', worktree, 'status', '--short'], { encoding: 'utf8' })).toBe('')
  })

  it('should leave the folder untouched when the workspace is the real repository', async () => {
    const { repository, saved } = buildWorktree()

    expect(await shareImageWithWorkspace(saved, '/codex/exec-1.png', repository)).toBeUndefined()
    expect(existsSync(path.join(repository, '.nous-contexto'))).toBe(false)
  })
})
