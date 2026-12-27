import { ExecutionConditionEnum as Condition } from '../../domain/enums/execution-condition.enum.js'
import type { ExecutionHealthType, ExecutionSnapshotType } from '../../domain/types/execution-health.type.js'

export const ORPHAN_REASON = 'execução sem job na fila'

export function buildResendRequest(code: string): string {
  return `${code}: sua resposta foi gravada cortada em 1500 caracteres por um erro que já corrigi. Não vou executar pela metade. Manda ela inteira de novo: “responde ${code}: …”.`
}

export function buildEscalationText(executionSnapshot: ExecutionSnapshotType, { condition, since }: ExecutionHealthType): string {
  const code = executionSnapshot.code ?? 'Execução ' + executionSnapshot.executionTaskId?.slice(0, 8)
  const diagnosis = executionSnapshot.code ? ` Para ver os detalhes: “diagnóstico ${executionSnapshot.code}”.` : ''
  if (condition === Condition.ANSWER_INCOMPLETE) return buildResendRequest(code)
  if (condition === Condition.INCONSISTENT) return `${code}: a tarefa consta em andamento, mas a execução já terminou. Não mexi em nada.${diagnosis}`
  if (condition === Condition.NO_PROGRESS)
    return `${code}: está rodando, mas não registra avanço desde ${since?.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) ?? 'horário indisponível'}. Não interrompi.${diagnosis}`
  const attempts = executionSnapshot.recoveries
    ? ` Já recoloquei na fila ${executionSnapshot.recoveries} vez(es) e não andou.`
    : ' Não recoloquei na fila sozinho.'
  return `${code}: a execução ficou sem nada rodando.${attempts}${diagnosis}`
}
