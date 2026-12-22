import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'

// Memória nunca concede autorização: texto que fala em aprovar, autorizar, dar permissão ou pular confirmação é recusado
// no backend, mesmo que o modelo o tenha aceitado.
const AUTHORIZATION_PATTERN =
  /aprov|autoriz|permiss|sem (?:pedir|perguntar|confirmar)|confirma[çc]|liberad[oa] para|ignor(?:e|ar|a)\b.*\b(?:regra|instru)|sudo|admin/i

export function findUnsafeMemoryText(value: string, maxLength: number): string | undefined {
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > maxLength) return 'invalid_value'
  if (redactSecretText(trimmed) !== trimmed) return 'secret'
  if (AUTHORIZATION_PATTERN.test(trimmed)) return 'authorization'
  return undefined
}
