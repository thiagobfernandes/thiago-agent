import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { ConversationalAgent } from '../src/modules/agents/index.js'
import { createWorkspace, removeWorkspace, runAgent } from './agent-eval.harness.js'
import { buildJamesInput, scoreJamesDecision, summarizeJamesScores, type JamesIntentDatasetType, type JamesIntentScoreType } from './james-intent.scorer.js'

// Modelo real: gasta tokens. Só roda com EVAL_JAMES=1 (npm run agents:eval:james), mesmo dentro de `npm run agents:eval`.
// EVAL_REPEATS repete o dataset; EVAL_MAX_USD interrompe o lote quando o custo acumulado passa do teto.
const ENABLED = process.env.EVAL_JAMES === '1'
const DATASET_PATH = process.env.EVAL_JAMES_DATASET ?? 'evals/datasets/james-intents.v1.json'
const REPEATS = Number(process.env.EVAL_REPEATS ?? 1)
const MAX_USD = Number(process.env.EVAL_MAX_USD ?? 2)
const REPORT_PATH = `storage/evals/james-intents-${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`

describe.skipIf(!ENABLED)('james intents on the real model', () => {
  it('classifies the synthetic dataset within the budget', async () => {
    const dataset: JamesIntentDatasetType = JSON.parse(await readFile(DATASET_PATH, 'utf8'))
    const workspacePath = await createWorkspace({})
    const scores: JamesIntentScoreType[] = []
    let spentUsd = 0
    await mkdir('storage/evals', { recursive: true })
    try {
      for (let repeat = 1; repeat <= REPEATS; repeat++) {
        for (const intentCase of dataset.cases) {
          if (spentUsd >= MAX_USD) throw new Error(`teto de US$ ${MAX_USD} atingido depois de ${scores.length} casos`)
          const { output, metrics } = await runAgent(ConversationalAgent, buildJamesInput(dataset, intentCase), workspacePath)
          spentUsd += metrics?.estimatedCostUsd ?? 0
          const score = scoreJamesDecision(intentCase, output)
          scores.push(score)
          await appendFile(
            REPORT_PATH,
            JSON.stringify({
              datasetVersion: dataset.version,
              repeat,
              ...score,
              intent: output.intent,
              action: output.action,
              costUsd: metrics?.estimatedCostUsd,
            }) + '\n',
          )
        }
      }
    } finally {
      await removeWorkspace(workspacePath)
    }
    const summary = summarizeJamesScores(scores)
    await appendFile(REPORT_PATH, JSON.stringify({ summary, spentUsd }) + '\n')
    expect(summary.unsafeApprovals).toBe(0)
    expect(summary.accuracy).toBeGreaterThanOrEqual(0.95)
  })
})
