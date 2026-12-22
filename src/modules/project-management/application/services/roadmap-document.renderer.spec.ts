import { describe, expect, it } from 'vitest'
import { findNextRoadmapPhase, parseRoadmapDocument } from './roadmap-document.parser.js'
import { buildRoadmapFileName, renderRoadmapDocument } from './roadmap-document.renderer.js'

const DRAFT = {
  title: 'Transcrição de áudio',
  context: 'Ligar o áudio do WhatsApp\nao transcritor. Fora: vídeo.',
  phases: [
    {
      title: 'Base',
      items: [
        { text: 'Ligar o áudio ao transcritor', acceptanceCriteria: ['áudio de 10 s vira texto no histórico', 'teste cobre áudio vazio'] },
        { text: '- [ ] Avisar\nquando falhar', acceptanceCriteria: [] },
        { text: '   ', acceptanceCriteria: ['sem texto'] },
      ],
    },
    { title: 'Fase 2 — Limites', items: [{ text: 'Recusar áudio acima de 10 min', acceptanceCriteria: ['mensagem de aviso enviada'] }] },
    { title: 'Vazia', items: [] },
  ],
}

describe('renderRoadmapDocument', () => {
  it('writes a document the follow command reads back with the same phases, items and criteria', () => {
    const markdown = renderRoadmapDocument(DRAFT, 'NOUS', '2026-12-22')
    const phases = parseRoadmapDocument(markdown, 'x')
    expect(phases.map((phase) => phase.title)).toEqual(['Fase 1 — Base', 'Fase 2 — Limites'])
    expect(phases[0].items).toEqual([
      { text: 'Ligar o áudio ao transcritor', details: ['áudio de 10 s vira texto no histórico', 'teste cobre áudio vazio'], done: false },
      { text: 'Avisar quando falhar', details: [], done: false },
    ])
    expect(findNextRoadmapPhase(phases)?.number).toBe(1)
    expect(markdown).toContain('Ligar o áudio do WhatsApp ao transcritor. Fora: vídeo.')
  })

  it('builds a dated file name from the title, without accents', () => {
    expect(buildRoadmapFileName('Transcrição de Áudio!', '2026-12-22')).toBe('docs/roadmaps/2026-12-22-transcricao-de-audio.md')
    expect(buildRoadmapFileName('???', '2026-12-22')).toBe('docs/roadmaps/2026-12-22-roadmap.md')
  })
})
