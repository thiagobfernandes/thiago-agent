import { buildTaskDetails } from './task-details.builder.js'

const task = { code: 'ORB-045', title: 'Filtro', taskStatus: 'done', planText: 'Plano pro Orbita · revisão 1:\n\ntexto completo', steps: [] }

describe('buildTaskDetails', () => {
  it('returns the full plan while nothing ran', () => {
    expect(buildTaskDetails(task)).toBe(task.planText)
    expect(buildTaskDetails({ ...task, planText: undefined })).toContain('Ainda não há plano')
  })

  it('shows plan, delivery, checks, open review points and gaps of the last run', () => {
    const steps = [
      { nodeKey: 'supervisor', result: { executionPlan: { summary: 'Criar filtro', steps: [{ title: 'Criar rota', detail: 'src/a.ts' }] } } },
      { nodeKey: 'developer', result: { developerReport: { summary: 'antigo', changedFiles: [] } } },
      {
        nodeKey: 'developer',
        result: {
          developerReport: {
            summary: 'Filtro criado',
            changedFiles: ['src/a.ts'],
            verification: { commands: [{ command: 'npm test', result: 'not_run' }], gaps: ['sem teste de carga'] },
          },
        },
      },
      { nodeKey: 'reviewer', result: { reviewVerdict: { approved: false, issues: [{ file: 'src/a.ts', detail: 'falta teste' }] } } },
    ]
    const text = buildTaskDetails({ ...task, steps })
    for (const expected of ['Criar filtro', 'Criar rota — src/a.ts', 'Filtro criado', 'npm test: não rodou', 'sem teste de carga', 'src/a.ts: falta teste'])
      expect(text).toContain(expected)
    expect(text).not.toContain('antigo')
  })

  it('survives a step saved in another shape', () => {
    const steps = [{ nodeKey: 'developer', result: { developerReport: { summary: 3, changedFiles: 'x', verification: [] } } }]
    expect(buildTaskDetails({ ...task, steps })).toContain('ORB-045')
  })
})
