import { extractAbsolutePaths, extractAccessRequest, extractAdvisorPaths, isAccessQuestion } from './task-access.js'

describe('task access', () => {
  it('should extract absolute paths without trailing punctuation or URLs', () => {
    const paths = extractAbsolutePaths('Leia /home/owner/dev/contexty/marketing/README.md, e veja https://example.com/a/b.')

    expect(paths).toEqual(['/home/owner/dev/contexty/marketing/README.md'])
  })

  it('should recognize access questions and leave product decisions to the owner', () => {
    expect(isAccessQuestion('Pode disponibilizar para leitura o guia de marketing?')).toBe(true)
    expect(isAccessQuestion('A junção depende de comandos que só o Hermes pode rodar')).toBe(true)
    expect(isAccessQuestion('Qual preço aparece na oferta?')).toBe(false)
  })

  it('should not turn an access question without paths into an automatic request', () => {
    expect(extractAccessRequest({ summary: 'x', changedFiles: [], ownerDecision: 'Pode liberar a leitura do guia?' })).toBeUndefined()
  })

  it('should keep only advisor paths outside the task folder, without line ranges', () => {
    const resolution = { question: 'q', answer: 'Veja /repo/marketing/README.md', evidence: ['/tmp/workspace/src/a.ts:10-20', '/repo/brand/logo.png:3'] }

    expect(extractAdvisorPaths([resolution], '/tmp/workspace')).toEqual(['/repo/marketing/README.md', '/repo/brand/logo.png'])
  })
})
