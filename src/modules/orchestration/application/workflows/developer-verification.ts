import type { DeveloperReportType, DeveloperVerificationType, ExecutionPlanType } from '../../../agents/index.js'
import { VerificationStatusEnum } from '../../domain/enums/verification-status.enum.js'

export type VerificationAssessmentType = { status: VerificationStatusEnum; findings: string[] }

// Só entrega de código com arquivo alterado tem verificação obrigatória. O texto do resumo não conta: vale o bloco verification.
export function assessDeveloperVerification(
  developerReport: DeveloperReportType | undefined,
  executionPlan: ExecutionPlanType | undefined,
): VerificationAssessmentType | undefined {
  if (!developerReport?.changedFiles.length) return undefined
  const verification = developerReport.verification
  if (!verification) return { status: VerificationStatusEnum.INCOMPLETE, findings: ['o relatório não trouxe a verificação'] }
  const failures = extractFailures(verification)
  if (failures.length) return { status: VerificationStatusEnum.FAILED, findings: [...failures, ...extractMissingChecks(verification, executionPlan)] }
  const missingChecks = extractMissingChecks(verification, executionPlan)
  if (missingChecks.length) return { status: VerificationStatusEnum.INCOMPLETE, findings: missingChecks }
  return { status: VerificationStatusEnum.VERIFIED, findings: [] }
}

export function buildVerificationNote(verificationAssessment: VerificationAssessmentType | undefined): string | undefined {
  if (!verificationAssessment || verificationAssessment.status === VerificationStatusEnum.VERIFIED) return undefined
  const heading = verificationAssessment.status === VerificationStatusEnum.FAILED ? 'Verificação com falha' : 'Entrega não totalmente validada'
  return `⚠️ ${heading}: ${verificationAssessment.findings.join('; ')}.`
}

// Código de saída diferente de zero vence o "passed" declarado.
function extractFailures(verification: DeveloperVerificationType): string[] {
  const failedCommands = verification.commands
    .filter((command) => command.result === 'failed' || (command.exitCode !== undefined && command.exitCode !== 0))
    .map((command) => `falhou: ${command.command}`)
  const unmetCriteria = verification.criteria
    .filter((criterion) => criterion.status === 'not_met')
    .map((criterion) => `critério não atendido: ${criterion.criterion}`)
  return [...failedCommands, ...unmetCriteria]
}

function extractMissingChecks(verification: DeveloperVerificationType, executionPlan: ExecutionPlanType | undefined): string[] {
  const notRun = verification.commands.filter((command) => command.result === 'not_run').map((command) => `não executado: ${command.command}`)
  const noPassedCommand = verification.commands.some((command) => command.result === 'passed') ? [] : ['nenhum comando de verificação passou']
  const notVerified = verification.criteria
    .filter((criterion) => criterion.status === 'not_verified')
    .map((criterion) => `critério não verificado: ${criterion.criterion}`)
  const expectedCriteria = executionPlan?.acceptanceCriteria.length ?? 0
  const uncovered =
    verification.criteria.length < expectedCriteria ? [`${expectedCriteria - verification.criteria.length} critério(s) de aceite sem resposta`] : []
  const gaps = verification.gaps.map((gap) => `lacuna: ${gap}`)
  return [...notRun, ...noPassedCommand, ...notVerified, ...uncovered, ...gaps]
}
