import { ProjectExecutionStageEnum as Stage } from '../../domain/enums/project-execution-stage.enum.js'
import { buildStepComment } from './project-step-comment.builder.js'

describe('buildStepComment', () => {
  it('should describe the review round, every issue and the cost when the reviewer asks for changes', () => {
    const comment = buildStepComment('KRO-001', {
      executionTaskId: 'e1',
      stage: Stage.CHANGES_REQUESTED,
      reviewRound: 2,
      details: ['src/app.ts: falta validar o token', 'src/app.spec.ts: teste de erro ausente'],
      totalCostUsd: 1.234,
    })

    expect(comment).toContain('**[KRO-001] 🔍 Reviewer pediu correções** · rodada 2')
    expect(comment).toContain('**Pontos levantados**\n- src/app.ts: falta validar o token\n- src/app.spec.ts: teste de erro ausente')
    expect(comment).toContain('US$ 1.23')
  })

  it('should list the plan steps and the changed files when the supervisor and developer report', () => {
    const planned = buildStepComment('CTX-001', {
      executionTaskId: 'e1',
      stage: Stage.PLANNED,
      resultSummary: 'Criar login',
      details: ['Criar rota — POST /login'],
    })
    const developed = buildStepComment('CTX-001', { executionTaskId: 'e1', stage: Stage.DEVELOPED, resultSummary: 'Feito', changedFiles: ['src/login.ts'] })

    expect(planned).toContain('**Resumo**\nCriar login')
    expect(planned).toContain('**Passos**\n- Criar rota — POST /login')
    expect(developed).toContain('**Arquivos alterados**\n- src/login.ts')
  })

  it('should cap long lists and remove credentials when the report is large', () => {
    const comment = buildStepComment('CTX-001', {
      executionTaskId: 'e1',
      stage: Stage.DEVELOPED,
      resultSummary: 'token ghp_abcdefghijklmnopqrstuvwxyz0123456789 vazou',
      changedFiles: Array.from({ length: 45 }, (_unused, index) => `file-${index}.ts`),
    })

    expect(comment).toContain('- … e mais 5')
    expect(comment).not.toContain('ghp_abcdefghijklmnopqrstuvwxyz0123456789')
  })
})
