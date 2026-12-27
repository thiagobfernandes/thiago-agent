import { TaskJobStateEnum } from '../../../tasks/index.js'
import { ExecutionConditionEnum as Condition } from '../../domain/enums/execution-condition.enum.js'
import { buildTaskDiagnosis, describeCost, type TaskDiagnosisInputType } from './diagnosis-text.builder.js'

const NOW = new Date('2026-12-27T06:00:00Z')

function buildInput(input: Partial<TaskDiagnosisInputType> = {}): TaskDiagnosisInputType {
  return {
    executionSnapshot: {
      executionTaskId: '933b2e81-066f-4377-998e-c078df96f37d',
      executionStatus: 'QUEUED',
      attempt: 2,
      projectTaskId: 'task-1',
      code: 'ORB-045',
      title: 'Registrar decisões',
      taskStatus: 'in_development',
      cardSyncPending: false,
      recoveries: 0,
      legacyAnswerTruncated: false,
    },
    executionHealth: { condition: Condition.ORPHAN },
    jobState: TaskJobStateEnum.MISSING,
    timeline: [],
    costs: [],
    tools: [],
    now: NOW,
    ...input,
  }
}

describe('buildTaskDiagnosis', () => {
  it('says nothing is running even though the task status says in development', () => {
    const diagnosis = buildTaskDiagnosis(buildInput())
    expect(diagnosis).toContain('travada: nada está rodando')
    expect(diagnosis).toContain('não é prova de atividade): em desenvolvimento')
    expect(diagnosis).toMatch(/\*Pode ser \(não confirmado\)\*\n• a execução criada pela sua resposta/)
    expect(diagnosis).toContain('nenhum agente rodou nesta execução')
  })

  it('shows what is missing instead of assuming it', () => {
    const agent = { executionId: 'a', agentRole: 'developer', status: 'RUNNING', startedAt: new Date(NOW.getTime() - 600_000) }
    const { executionSnapshot } = buildInput()
    const diagnosis = buildTaskDiagnosis(
      buildInput({
        executionSnapshot: { ...executionSnapshot, executionStatus: 'RUNNING', agent },
        executionHealth: { condition: Condition.WORKING },
        jobState: undefined,
      }),
    )
    expect(diagnosis).toMatch(/\*Sem informação\*\n• estado da fila\n• sinal de vida do agente\n• consumo/)
    expect(diagnosis).toContain('último avanço indisponível')
  })

  it('warns about a documentation task approved as read only', () => {
    const { executionSnapshot } = buildInput()
    const withCategory = (operationCategory: string) =>
      buildTaskDiagnosis(buildInput({ executionSnapshot: { ...executionSnapshot, taskType: 'documentation', operationCategory } }))
    expect(withCategory('technical_review')).toContain('aprovada como só leitura')
    expect(withCategory('documentation')).not.toContain('aprovada como só leitura')
  })

  it('hides the internal activity key from the timeline', () => {
    const summary = '00000000-0000-4000-8000-00000000000b:blocked:0 · Verifique o escopo.'
    expect(buildTaskDiagnosis(buildInput({ timeline: [{ at: NOW, summary }] }))).toContain('• 03:00 Verifique o escopo.')
  })
})

describe('describeCost', () => {
  const cost = { label: 'x', executions: 2, tokens: 1500, cacheReadTokens: 0, knownCostUsd: 0.5, unknownCostExecutions: 1 }

  it('never turns an unknown cost into zero', () => {
    expect(describeCost(cost)).toContain('US$ 0.5000 estimado + 1 execução(ões) com custo indisponível')
    expect(describeCost({ ...cost, knownCostUsd: 0, unknownCostExecutions: 2 })).toMatch(/^custo indisponível/)
  })
})
