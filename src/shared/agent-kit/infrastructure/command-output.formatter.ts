// Limite de texto devolvido ao modelo por chamada de ferramenta no runtime Codex. O Claude Code corta a saída do Bash
// por conta própria (BASH_MAX_OUTPUT_LENGTH) e informa o código de saída.
export const MAX_TOOL_OUTPUT_CHARS = 30_000
const HEAD_SHARE = 1 / 3

export type CommandOutcomeType = { exitCode?: number; interrupted?: boolean; output: string }

// O resultado vem do código de saída, nunca do texto: uma saída cortada no meio não vira "testes passaram".
export function formatCommandOutcome(commandOutcome: CommandOutcomeType): string {
  return [buildStatusLine(commandOutcome), limitToolOutput(commandOutcome.output)].join('\n')
}

// Mantém começo e fim (resumo dos testes e erros costumam estar no fim) e diz quanto foi omitido.
export function limitToolOutput(output: string, maxChars = MAX_TOOL_OUTPUT_CHARS): string {
  if (output.length <= maxChars) return output
  const headChars = Math.floor(maxChars * HEAD_SHARE)
  const tailChars = maxChars - headChars
  const omittedChars = output.length - headChars - tailChars
  return `${output.slice(0, headChars)}\n[saída truncada: ${omittedChars} caracteres omitidos no meio]\n${output.slice(-tailChars)}`
}

function buildStatusLine({ exitCode, interrupted }: CommandOutcomeType): string {
  if (interrupted) return '[resultado NÃO verificado: o comando foi interrompido por tempo ou por excesso de saída]'
  if (exitCode === 0) return '[comando terminou com código 0]'
  return `[comando FALHOU com código ${exitCode ?? 'desconhecido'}]`
}
