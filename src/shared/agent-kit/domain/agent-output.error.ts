import { DomainException } from '../../domain/exceptions/domain.exception.js'

export const INVALID_STRUCTURED_OUTPUT = 'invalid structured output'

// O Claude devolve DomainException; o Codex deixa escapar o erro do Zod, cuja mensagem é a lista de problemas em JSON.
export function isInvalidStructuredOutput(error: unknown): boolean {
  if (error instanceof DomainException) return error.description === INVALID_STRUCTURED_OUTPUT
  if (!(error instanceof Error)) return false
  return error.name === 'ZodError' || /^\s*\[\s*\{\s*"code"/.test(error.message)
}
