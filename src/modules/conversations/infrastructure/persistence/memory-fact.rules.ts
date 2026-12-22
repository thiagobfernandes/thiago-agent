import { MemoryFactKindEnum } from '../../domain/enums/memory-fact-kind.enum.js'
import { MemoryFactRecordResultEnum, type CreateMemoryFactType, type MemoryFactType } from '../../domain/types/memory-fact.type.js'

// Regra única dos dois adapters (TypeORM e memória): o que fazer com o vigente do mesmo assunto.
export function decideFactRecord(current: MemoryFactType | undefined, createMemoryFact: CreateMemoryFactType): MemoryFactRecordResultEnum {
  if (!current) return MemoryFactRecordResultEnum.RECORDED
  if (current.kind === createMemoryFact.kind && normalize(current.statement) === normalize(createMemoryFact.statement))
    return MemoryFactRecordResultEnum.UNCHANGED
  if (createMemoryFact.kind === MemoryFactKindEnum.HYPOTHESIS && current.kind !== MemoryFactKindEnum.HYPOTHESIS) return MemoryFactRecordResultEnum.IGNORED
  return MemoryFactRecordResultEnum.RECORDED
}

function normalize(statement: string): string {
  return statement.trim().toLowerCase().replace(/\s+/g, ' ')
}
