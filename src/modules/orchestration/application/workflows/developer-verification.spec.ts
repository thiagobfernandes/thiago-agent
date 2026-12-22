import { ExecutionTrackEnum } from '../../../agents/index.js'
import type { DeveloperReportType, ExecutionPlanType } from '../../../agents/index.js'
import { VerificationStatusEnum } from '../../domain/enums/verification-status.enum.js'
import { assessDeveloperVerification, buildVerificationNote } from './developer-verification.js'

const executionPlan: ExecutionPlanType = {
  track: ExecutionTrackEnum.DEVELOPMENT,
  summary: 'plano',
  steps: [],
  affectedPaths: [],
  acceptanceCriteria: ['GET /health devolve 200', 'teste cobre a rota'],
  blockingQuestions: [],
}

function reportWith(verification?: DeveloperReportType['verification']): DeveloperReportType {
  return { summary: 'feito', changedFiles: ['src/health.ts'], verification }
}

const metCriteria = executionPlan.acceptanceCriteria.map((criterion) => ({ criterion, status: 'met' as const, evidence: 'health.spec.ts' }))

describe('assessDeveloperVerification (RM-023)', () => {
  it('should not require verification when nothing was changed', () => {
    expect(assessDeveloperVerification({ summary: 'pesquisa', changedFiles: [] }, executionPlan)).toBeUndefined()
  })

  it('should accept only passed commands and every criterion met', () => {
    const verification = { criteria: metCriteria, commands: [{ command: 'npm test', result: 'passed' as const, exitCode: 0 }], gaps: [] }
    expect(assessDeveloperVerification(reportWith(verification), executionPlan)).toEqual({ status: VerificationStatusEnum.VERIFIED, findings: [] })
  })

  it('should treat a report without verification as incomplete', () => {
    expect(assessDeveloperVerification(reportWith(), executionPlan)?.status).toBe(VerificationStatusEnum.INCOMPLETE)
  })

  it('should tell failed, not run and not verified apart', () => {
    const failed = assessDeveloperVerification(
      reportWith({ criteria: metCriteria, commands: [{ command: 'npm test', result: 'failed', exitCode: 1 }], gaps: [] }),
      executionPlan,
    )
    const notRun = assessDeveloperVerification(
      reportWith({
        criteria: metCriteria,
        commands: [
          { command: 'npm run build', result: 'passed', exitCode: 0 },
          { command: 'npm test', result: 'not_run', detail: 'suíte indisponível' },
        ],
        gaps: [],
      }),
      executionPlan,
    )
    const notVerified = assessDeveloperVerification(
      reportWith({
        criteria: [metCriteria[0], { criterion: 'teste cobre a rota', status: 'not_verified' }],
        commands: [{ command: 'npm test', result: 'passed', exitCode: 0 }],
        gaps: [],
      }),
      executionPlan,
    )
    expect(failed).toMatchObject({ status: VerificationStatusEnum.FAILED, findings: expect.arrayContaining(['falhou: npm test']) })
    expect(notRun).toEqual({ status: VerificationStatusEnum.INCOMPLETE, findings: ['não executado: npm test'] })
    expect(notVerified).toEqual({ status: VerificationStatusEnum.INCOMPLETE, findings: ['critério não verificado: teste cobre a rota'] })
  })

  it('should trust the exit code over a declared pass and count criteria left without answer', () => {
    const assessment = assessDeveloperVerification(
      reportWith({ criteria: [], commands: [{ command: 'npm test', result: 'passed', exitCode: 2 }], gaps: ['sem banco para o teste de integração'] }),
      executionPlan,
    )
    expect(assessment?.status).toBe(VerificationStatusEnum.FAILED)
    expect(assessment?.findings).toEqual(
      expect.arrayContaining(['falhou: npm test', '2 critério(s) de aceite sem resposta', 'lacuna: sem banco para o teste de integração']),
    )
  })

  it('should write a note only when the delivery is not fully validated', () => {
    expect(buildVerificationNote({ status: VerificationStatusEnum.VERIFIED, findings: [] })).toBeUndefined()
    expect(buildVerificationNote({ status: VerificationStatusEnum.INCOMPLETE, findings: ['não executado: npm test'] })).toBe(
      '⚠️ Entrega não totalmente validada: não executado: npm test.',
    )
  })
})
