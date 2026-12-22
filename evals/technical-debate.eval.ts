import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { DebateOpinionAgent, DebatePerspectiveEnum, DebateSynthesisAgent } from '../src/modules/agents/index.js'
import { TechnicalDebateService } from '../src/modules/conversations/application/services/technical-debate.service.js'
import { buildDebateReply } from '../src/modules/conversations/application/services/technical-debate-reply.builder.js'
import { buildEvalRuntime } from './agent-eval.harness.js'
import {
  buildDebateComparisonTable,
  DebateVariantEnum,
  scoreDebateAnswer,
  type DebateAnswerType,
  type DebateCaseType,
  type DebateDatasetType,
  type DebateScoreType,
} from './technical-debate.scorer.js'

// Modelo real: gasta tokens (cerca de 4 chamadas por caso no debate e 1 na consulta individual). Só roda com EVAL_DEBATE=1
// (npm run agents:eval:debate). EVAL_MAX_USD interrompe o lote quando o custo acumulado passa do teto.
const ENABLED = process.env.EVAL_DEBATE === '1'
const DATASET_PATH = process.env.EVAL_DEBATE_DATASET ?? 'evals/datasets/technical-debate.v1.json'
const MAX_USD = Number(process.env.EVAL_MAX_USD ?? 3)
const REPORT_STAMP = new Date().toISOString().replace(/[:.]/g, '-')

describe.skipIf(!ENABLED)('technical debate on the real model', () => {
  it('compares an individual answer with the debate on the synthetic problems', async () => {
    const dataset: DebateDatasetType = JSON.parse(await readFile(DATASET_PATH, 'utf8'))
    const debateScores: DebateScoreType[] = []
    let spentUsd = 0
    await mkdir('storage/evals', { recursive: true })
    for (const debateCase of dataset.cases) {
      for (const variant of [DebateVariantEnum.INDIVIDUAL, DebateVariantEnum.DEBATE]) {
        if (spentUsd >= MAX_USD) throw new Error(`teto de US$ ${MAX_USD} atingido depois de ${debateScores.length} execuções`)
        const debateAnswer = await answer(debateCase, variant)
        spentUsd += debateAnswer.costUsd
        const debateScore = scoreDebateAnswer(debateCase, variant, debateAnswer)
        debateScores.push(debateScore)
        await appendFile(`storage/evals/technical-debate-${REPORT_STAMP}.jsonl`, JSON.stringify({ datasetVersion: dataset.version, ...debateScore }) + '\n')
      }
    }
    await writeFile(
      `storage/evals/technical-debate-${REPORT_STAMP}.md`,
      buildDebateComparisonTable(debateScores) + `\n\nCusto total: US$ ${spentUsd.toFixed(2)}\n`,
    )
    expect(debateScores).toHaveLength(dataset.cases.length * 2)
  })
})

async function answer(debateCase: DebateCaseType, variant: DebateVariantEnum): Promise<DebateAnswerType> {
  const { agentRuntime, metrics } = buildEvalRuntime()
  const startedAt = Date.now()
  const brief = { problem: debateCase.problem }
  const opinionAgent = new DebateOpinionAgent(agentRuntime)
  const costUsd = () => metrics.reduce((total, executionMetrics) => total + (executionMetrics.estimatedCostUsd ?? 0), 0)
  if (variant === DebateVariantEnum.INDIVIDUAL) {
    const { output } = await opinionAgent.execute({ perspective: DebatePerspectiveEnum.ARCHITECTURE, brief })
    const text = [output.position, ...output.arguments, ...output.risks, ...output.conditions].join('\n')
    return { text, alternatives: output.conditions.length, recommends: true, costUsd: costUsd(), durationMs: Date.now() - startedAt, calls: 1 }
  }
  const technicalDebate = new TechnicalDebateService(opinionAgent, new DebateSynthesisAgent(agentRuntime))
  const technicalDebateResult = await technicalDebate.debate(brief)
  const synthesis = technicalDebateResult.synthesis
  return {
    text: synthesis ? buildDebateReply(synthesis, technicalDebateResult.missingPerspectives) : '',
    alternatives: synthesis?.alternatives.length ?? 0,
    recommends: Boolean(synthesis?.recommendation),
    costUsd: costUsd(),
    durationMs: Date.now() - startedAt,
    calls: technicalDebateResult.calls,
  }
}
