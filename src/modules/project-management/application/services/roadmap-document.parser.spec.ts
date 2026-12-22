import { describe, expect, it } from 'vitest'
import { findNextRoadmapPhase, markRoadmapItemDone, parseRoadmapDocument } from './roadmap-document.parser.js'

const DOCUMENT = [
  '# Roadmap do áudio',
  '',
  'Contexto livre que não vira tarefa.',
  '',
  '## Fase 1 — Limpeza',
  '- [x] Remover a pasta antiga de transcrição',
  '- [ ] Ligar o áudio do WhatsApp ao transcritor',
  '  - o mapper entrega o áudio para o caso de uso',
  '  - teste cobre áudio vazio e grande demais',
  '',
  '## Fase 2 — Aviso de falha',
  '- [ ] Avisar o dono quando a transcrição falhar',
  '* [ ] Registrar o log sem o conteúdo',
  '',
  '## Notas',
  'Sem itens aqui.',
].join('\n')

describe('parseRoadmapDocument', () => {
  it('turns each level-2 heading into a phase and each top-level checkbox into a task with its details', () => {
    const phases = parseRoadmapDocument(DOCUMENT, 'Roadmap')
    expect(phases.map((phase) => phase.title)).toEqual(['Fase 1 — Limpeza', 'Fase 2 — Aviso de falha'])
    expect(phases[0].items[1]).toEqual({
      text: 'Ligar o áudio do WhatsApp ao transcritor',
      details: ['o mapper entrega o áudio para o caso de uso', 'teste cobre áudio vazio e grande demais'],
      done: false,
    })
    expect(phases[1].items).toHaveLength(2)
  })

  it('treats a document without headings as a single phase', () => {
    expect(parseRoadmapDocument('- [ ] Fazer A\n- [ ] Fazer B', 'docs/x.md')).toEqual([
      {
        title: 'docs/x.md',
        items: [
          { text: 'Fazer A', details: [], done: false },
          { text: 'Fazer B', details: [], done: false },
        ],
      },
    ])
  })

  it('picks the first phase that still has an open item', () => {
    const next = findNextRoadmapPhase(parseRoadmapDocument(DOCUMENT, 'Roadmap'))
    expect(next?.number).toBe(1)
    expect(next?.phase.items.filter((item) => !item.done).map((item) => item.text)).toEqual(['Ligar o áudio do WhatsApp ao transcritor'])
    expect(findNextRoadmapPhase(parseRoadmapDocument('## F\n- [x] feito', 'R'))).toBeUndefined()
  })
})

describe('markRoadmapItemDone', () => {
  it('checks only the open item with the exact text', () => {
    const marked = markRoadmapItemDone(DOCUMENT, 'Ligar o áudio do WhatsApp ao transcritor')
    expect(marked).toContain('- [x] Ligar o áudio do WhatsApp ao transcritor')
    expect(marked).toContain('- [ ] Avisar o dono quando a transcrição falhar')
    expect(markRoadmapItemDone(DOCUMENT, 'Remover a pasta antiga de transcrição')).toBeUndefined()
    expect(markRoadmapItemDone(DOCUMENT, 'Item que não existe')).toBeUndefined()
  })
})
