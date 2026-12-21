import { ExecutionTrackEnum } from '../../../agents/index.js'
import { MAX_REVIEW_ROUNDS, TaskExecutionNodeEnum } from './task-execution.workflow.js'
import { buildTaskProgressText } from './task-progress-message.builder.js'

const executionPlan = {
  track: ExecutionTrackEnum.DEVELOPMENT,
  summary: 'criar GET /health',
  steps: [],
  acceptanceCriteria: [],
  affectedPaths: [],
  blockingQuestions: [],
}

describe('buildTaskProgressText', () => {
  const buildPlanText = (stepTitles: string[]) =>
    buildTaskProgressText({
      nodeName: TaskExecutionNodeEnum.SUPERVISOR,
      stateUpdate: { executionPlan: { ...executionPlan, steps: stepTitles.map((title) => ({ title, detail: 'detalhe técnico' })) } },
    })

  it('should send the plan in sections with numbered steps when the supervisor finishes without questions', () => {
    expect(buildPlanText(['Criar a rota', 'Testar a resposta'])).toBe(
      [
        '📋 *Plano montado*',
        '',
        'criar GET /health',
        '',
        '*O que vou fazer:*',
        '1. Criar a rota',
        '2. Testar a resposta',
        '',
        'Já estou começando e te aviso a cada etapa.',
      ].join('\n'),
    )
  })

  it('should leave the steps section out when the plan has no steps', () => {
    expect(buildPlanText([])).not.toContain('O que vou fazer')
  })

  it('should summarize the remaining steps when the plan is long', () => {
    const planText = buildPlanText(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'])

    expect(planText).toContain('6. f\n_e mais 2 passos_')
    expect(planText).not.toContain('7. g')
  })

  it('should stay silent when the supervisor has blocking questions', () => {
    const stateUpdate = { executionPlan: { ...executionPlan, blockingQuestions: ['Qual porta?'] } }
    expect(buildTaskProgressText({ nodeName: TaskExecutionNodeEnum.SUPERVISOR, stateUpdate })).toBeUndefined()
  })

  it('should keep the team conversation out of the owner chat when the developer asks the supervisor', () => {
    const answer = { executionPlan: { ...executionPlan, steps: [{ title: 'Usar Edit', detail: 'x' }] }, questionRounds: 1 }
    const question = { developerReport: { summary: '', changedFiles: [], technicalQuestion: 'Edit ou Write?' } }

    expect(buildTaskProgressText({ nodeName: TaskExecutionNodeEnum.SUPERVISOR, stateUpdate: answer })).toBeUndefined()
    expect(buildTaskProgressText({ nodeName: TaskExecutionNodeEnum.DEVELOPER, stateUpdate: question })).toBeUndefined()
  })

  it('should count the changed files when the developer finishes', () => {
    const stateUpdate = { developerReport: { summary: 'feito', changedFiles: ['src/a.ts'] } }
    expect(buildTaskProgressText({ nodeName: TaskExecutionNodeEnum.DEVELOPER, stateUpdate })).toBe('Alterações feitas em 1 arquivo. Agora vou revisar tudo.')
  })

  it('should tell whether the review passed, needs fixes or ran out of rounds', () => {
    const issue = { file: 'src/a.ts', detail: 'falta teste' }
    const buildReviewText = (approved: boolean, reviewRounds: number) =>
      buildTaskProgressText({
        nodeName: TaskExecutionNodeEnum.REVIEWER,
        stateUpdate: { reviewVerdict: { approved, issues: approved ? [] : [issue, issue] }, reviewRounds },
      })

    expect(buildReviewText(true, 1)).toBe('Revisão ok! Vou só atualizar a documentação e já te conto o resultado.')
    expect(buildReviewText(false, 1)).toBe('Na revisão encontrei 2 pontos para ajustar. Já estou corrigindo.')
    expect(buildReviewText(false, MAX_REVIEW_ROUNDS)).toBe('Ainda ficaram 2 pontos da revisão em aberto. Vou fechar e te conto o que falta.')
  })

  it('should not notify the documentation and finalizer steps', () => {
    expect(buildTaskProgressText({ nodeName: TaskExecutionNodeEnum.DOCUMENTATION, stateUpdate: {} })).toBeUndefined()
    expect(buildTaskProgressText({ nodeName: TaskExecutionNodeEnum.FINALIZER, stateUpdate: {} })).toBeUndefined()
  })
})
