import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { saveGeneratedImage } from './codex-local.runtime.js'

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
