// O resultado de teste e de build fica no fim da saída; as linhas de erro do meio garantem que nenhuma falha suma no corte.
const ERROR_LINE_PATTERN =
  /\b(?:error|errors|fail|failed|failure|failing|exception|panic|fatal|warning|denied|cannot|unable)\b|✗|✖|×|ERR!|^\s+at\s|^\s*(?:FAIL|ERROR)\b/i
const HEAD_SHARE = 0.2
const TAIL_SHARE = 0.6
const ERROR_SHARE = 0.2

export type TrimmedOutputType = { text: string; linesOmitted: number; totalLines: number }

// Pura: devolve undefined quando a saída cabe no limite.
export function trimCommandOutput(output: string, maxLines: number, fullOutputPath?: string): TrimmedOutputType | undefined {
  const lines = output.split('\n')
  if (lines.length <= maxLines) return undefined
  const headCount = Math.floor(maxLines * HEAD_SHARE)
  const tailCount = Math.floor(maxLines * TAIL_SHARE)
  const middle = lines.slice(headCount, lines.length - tailCount)
  const errorLines = extractErrorLines(middle, Math.floor(maxLines * ERROR_SHARE))
  const linesOmitted = middle.length - errorLines.kept.length
  const text = [
    ...lines.slice(0, headCount),
    buildOmissionNotice(linesOmitted, lines.length, errorLines, fullOutputPath),
    ...errorLines.kept,
    ...(errorLines.kept.length ? ['[... fim das linhas de erro do trecho omitido ...]'] : []),
    ...lines.slice(lines.length - tailCount),
  ].join('\n')
  return { text, linesOmitted, totalLines: lines.length }
}

type ErrorLinesType = { kept: string[]; dropped: number }

function extractErrorLines(middleLines: string[], maxErrorLines: number): ErrorLinesType {
  const matching = middleLines.filter((middleLine) => ERROR_LINE_PATTERN.test(middleLine))
  return { kept: matching.slice(0, maxErrorLines), dropped: Math.max(0, matching.length - maxErrorLines) }
}

function buildOmissionNotice(linesOmitted: number, totalLines: number, errorLines: ErrorLinesType, fullOutputPath?: string): string {
  const where = fullOutputPath
    ? `saída completa em ${fullOutputPath}: leia com Read (offset/limit) ou Grep se precisar do trecho omitido`
    : 'rode de novo com filtro (grep, tail) se precisar do trecho omitido'
  const errors = errorLines.kept.length
    ? ` Abaixo, ${errorLines.kept.length} linhas com padrão de erro do trecho omitido${errorLines.dropped ? ` (mais ${errorLines.dropped} não mostradas)` : ''}.`
    : ' Nenhuma linha com padrão de erro no trecho omitido.'
  return `[... ${linesOmitted} de ${totalLines} linhas omitidas pelo NOUS para economizar contexto; ${where}.${errors}]`
}
