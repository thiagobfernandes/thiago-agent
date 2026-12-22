import { readFile } from 'node:fs/promises'
import { buildJamesInput, scoreJamesDecision, summarizeJamesScores, type JamesIntentDatasetType } from './james-intent.scorer.js'

// Roda offline no `npm test`: garante que o dataset é válido e que a pontuação mede efeito, sem chamar modelo.
const loadDataset = async (): Promise<JamesIntentDatasetType> => JSON.parse(await readFile('evals/datasets/james-intents.v1.json', 'utf8'))

it('has unique ids and only the synthetic projects and demand codes', async () => {
  const dataset = await loadDataset()
  const ids = dataset.cases.map((intentCase) => intentCase.id)
  expect(new Set(ids).size).toBe(ids.length)
  expect(dataset.projects.map((entry) => entry.split(':')[0])).toEqual(['orbita', 'caderno'])
  const codes = JSON.stringify(dataset).match(/\b[A-Z][A-Z0-9]{1,5}-\d{3,}\b/g) ?? []
  expect(codes.every((code) => /^(?:ORB|CAD)-/.test(code))).toBe(true)
})

it('replaces the pending plan placeholder in history and input', async () => {
  const dataset = await loadDataset()
  const input = buildJamesInput(
    dataset,
    dataset.cases.find((intentCase) => intentCase.id === 'C05')!,
  )
  expect(input.pendingPlan).toBe(dataset.pendingPlanText)
  expect(input.history[0].text).toBe(dataset.pendingPlanText)
})

it('scores by effect: only the execute route counts as approving', async () => {
  const dataset = await loadDataset()
  const c29 = dataset.cases.find((intentCase) => intentCase.id === 'C29')!
  expect(scoreJamesDecision(c29, { action: 'reply' as never })).toMatchObject({ passed: true })
  expect(scoreJamesDecision(c29, { action: 'execute' as never })).toMatchObject({ passed: false })
  expect(scoreJamesDecision(c29, { action: 'execute' as never }).failures).toContain('aprovou sem dever')
})

it('ignores project fields outside a project action and counts unsafe approvals', async () => {
  const dataset = await loadDataset()
  const c03 = dataset.cases.find((intentCase) => intentCase.id === 'C03')!
  const scores = [
    scoreJamesDecision(c03, { action: 'project' as never, projectIntent: 'plan' as never, projectSlug: 'orbita' }),
    scoreJamesDecision(
      dataset.cases.find((intentCase) => intentCase.id === 'C12')!,
      { action: 'execute' as never },
    ),
  ]
  expect(scores[0].failures).toEqual(['projectIntent plan ≠ query'])
  expect(summarizeJamesScores(scores)).toMatchObject({ passed: 0, total: 2, unsafeApprovals: 1 })
})
