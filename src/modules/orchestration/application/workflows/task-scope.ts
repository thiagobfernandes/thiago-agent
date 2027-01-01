import { ExecutionPolicy, isValidationPath, Operation, policies } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { ExecutionTrackEnum } from '../../../agents/index.js'
import type { DeveloperReportType, ExecutionPlanType } from '../../../agents/index.js'

export function buildTrackForOperation(operation: Operation, access: string): ExecutionTrackEnum {
  if (operation === Operation.VisualAsset) return ExecutionTrackEnum.VISUAL_ASSET
  if (access === 'write' || access === 'docs') return ExecutionTrackEnum.DEVELOPMENT
  if (access === 'test') return ExecutionTrackEnum.VALIDATION
  return ExecutionTrackEnum.RESEARCH
}

export function isOutsideAuthorizedScope(access: string, changedFiles: string[]): boolean {
  if (!changedFiles.length || access === 'write' || access === 'docs') return false
  if (access === 'test') return changedFiles.some((changedFile) => !isValidationPath(changedFile))
  return true
}

// A trilha vem da operação aprovada, não do modelo; arquivo alterado fora do acesso da operação derruba a etapa.
export function enforceTaskScope<Update extends { executionPlan?: ExecutionPlanType; developerReport?: DeveloperReportType }>(
  output: Update,
  policy: ExecutionPolicy,
): Update {
  const access = policies[policy.operation].access
  const scoped = output.executionPlan ? { ...output, executionPlan: { ...output.executionPlan, track: buildTrackForOperation(policy.operation, access) } } : output
  if (isOutsideAuthorizedScope(access, scoped.developerReport?.changedFiles ?? [])) throw Error('Alteração fora do escopo autorizado')
  return scoped
}
