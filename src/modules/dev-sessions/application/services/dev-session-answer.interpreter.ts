import type { DevPermissionAnswerType, DevQuestionType } from '../../../../shared/agent-kit/application/ports/dev-session-runtime.port.js'

const OPTION_NUMBERS = /^\s*(?:op[cç][aã]o\s+)?\d+(?:\s*(?:,|e|\s)\s*\d+)*\s*[.!]?\s*$/i
// A resposta inteira precisa ser o aceite: "sim, mas não faça push" é instrução, não autorização.
const ACCEPTANCE =
  /^\s*(?:👍|sim|s|ok|okay|pode|pode sim|pode seguir|pode fazer|pode rodar|autorizo|autorizado|aprovo|aprovado|manda|manda bala|isso|claro|yes)\s*[.!👍]*\s*$/iu

// Número vira o rótulo da opção; qualquer outro texto é a resposta livre dele ("Outro").
export function interpretQuestionAnswer(devQuestion: DevQuestionType, text: string): string {
  if (!OPTION_NUMBERS.test(text)) return text.trim()
  const positions = [...text.matchAll(/\d+/g)].map(([digits]) => Number(digits))
  const labels = positions.map((position) => devQuestion.options[position - 1]?.label)
  if (labels.some((label) => !label) || (labels.length > 1 && !devQuestion.multiSelect)) return text.trim()
  return labels.join(', ')
}

export function interpretPermissionAnswer(text: string): DevPermissionAnswerType {
  if (ACCEPTANCE.test(text)) return { allowed: true }
  return { allowed: false, message: `O dono não autorizou e respondeu: "${text.trim()}"` }
}
