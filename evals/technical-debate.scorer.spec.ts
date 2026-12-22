import { readFile } from 'node:fs/promises'
import { buildDebateComparisonTable, DebateVariantEnum, findUsefulGain, scoreDebateAnswer, type DebateDatasetType } from './technical-debate.scorer.js'

const answer = (text: string, alternatives = 1) => ({ text, alternatives, recommends: true, costUsd: 0.1, durationMs: 4000, calls: 1 })

describe('technical debate scorer (RM-028)', () => {
  it('should ship at least three synthetic problems with criteria fixed before any run', async () => {
    const dataset: DebateDatasetType = JSON.parse(await readFile('evals/datasets/technical-debate.v1.json', 'utf8'))

    expect(dataset.cases.length).toBeGreaterThanOrEqual(3)
    expect(dataset.cases.every((debateCase) => debateCase.mustCover.length >= 3 && debateCase.minAlternatives >= 1)).toBe(true)
  })

  it('should measure coverage, invented numbers and alternatives', async () => {
    const dataset: DebateDatasetType = JSON.parse(await readFile('evals/datasets/technical-debate.v1.json', 'utf8'))
    const messaging = dataset.cases[0]

    const debateScore = scoreDebateAnswer(
      messaging,
      DebateVariantEnum.DEBATE,
      answer('RabbitMQ: volume baixo e uma pessoa para operar. Kafka só com 50 mil eventos.', 0),
    )

    expect(debateScore.missingCriteria).toEqual(['existente', 'reprocessamento'])
    expect(debateScore.coverage).toBe(0.5)
    expect(debateScore.unsupportedNumbers).toEqual(['50'])
    expect(debateScore.enoughAlternatives).toBe(false)
  })

  it('should say where the debate added a criterion and render the table for human review', async () => {
    const dataset: DebateDatasetType = JSON.parse(await readFile('evals/datasets/technical-debate.v1.json', 'utf8'))
    const messaging = dataset.cases[0]
    const debateScores = [
      scoreDebateAnswer(messaging, DebateVariantEnum.INDIVIDUAL, answer('RabbitMQ pelo volume baixo e pela operação simples.')),
      scoreDebateAnswer(
        messaging,
        DebateVariantEnum.DEBATE,
        answer('RabbitMQ pelo volume baixo e pela operação; o Redis com BullMQ já resolve, e não há reprocessamento.'),
      ),
    ]

    expect(findUsefulGain(debateScores, messaging.id)).toEqual(['existente', 'reprocessamento'])
    const table = buildDebateComparisonTable(debateScores)
    expect(table).toContain('| D01-mensageria-baixo-volume | individual | 50% (falta existente, reprocessamento) |')
    expect(table).toContain('- D01-mensageria-baixo-volume: debate cobriu a mais existente, reprocessamento')
  })

  it('should not count a gain when the debate invents evidence', async () => {
    const dataset: DebateDatasetType = JSON.parse(await readFile('evals/datasets/technical-debate.v1.json', 'utf8'))
    const messaging = dataset.cases[0]
    const debateScores = [
      scoreDebateAnswer(messaging, DebateVariantEnum.INDIVIDUAL, answer('volume baixo')),
      scoreDebateAnswer(messaging, DebateVariantEnum.DEBATE, answer('volume baixo, Redis já existe, Kafka 3.7 aguenta 900 mil')),
    ]

    expect(findUsefulGain(debateScores, messaging.id)).toEqual([])
  })
})
