import { createHash } from 'node:crypto'
import { TokenOptimizationModeEnum } from './token-optimization-environment.schema.js'

// Estimativa: ~4 bytes por token em código e texto em inglês/português. É ordem de grandeza, não contagem do tokenizer.
const BYTES_PER_ESTIMATED_TOKEN = 4
const MAX_TRACKED_TOOLS = 40
const OTHER_TOOLS_KEY = 'other'
// Depois de tantas chamadas, a leitura antiga pode ter sido limpa do contexto pelo SDK: aí reler é legítimo.
const REPEAT_READ_WINDOW_CALLS = 20

export type ToolOutputSizeType = { bytes: number; lines: number; estimatedTokens: number }

type ToolTotalsType = { calls: number; bytes: number; lines: number; estimatedTokens: number }

type ReadRecordType = { contentHash: string; callIndex: number; notified: boolean }

export type RepeatReadVerdictType = { repeated: boolean; replace: boolean; previousCallIndex?: number }

export type ToolOutputSummaryType = {
  estimated: true
  calls: number
  byTool: Record<string, ToolTotalsType>
  reads: { full: number; partial: number; repeated: number }
  readGate: { mode: TokenOptimizationModeEnum; overLimit: number; denied: number }
  bashTrim: { mode: TokenOptimizationModeEnum; overLimit: number; trimmed: number; linesOmitted: number; estimatedTokensSaved: number }
  repeatRead: { mode: TokenOptimizationModeEnum; replaced: number; estimatedTokensSaved: number }
  compactions: number
  hookFailures: number
}

type MeterModesType = { readGate: TokenOptimizationModeEnum; bashTrim: TokenOptimizationModeEnum; repeatRead: TokenOptimizationModeEnum }

// Um medidor por execução de agente. Guarda só tamanhos, contagens, nomes de ferramenta e hashes, nunca conteúdo nem caminho (regra 08).
export class ToolOutputMeter {
  private readonly byTool = new Map<string, ToolTotalsType>()
  private readonly readsByKey = new Map<string, ReadRecordType>()
  private calls = 0
  private readonly reads = { full: 0, partial: 0, repeated: 0 }
  private readonly readGate = { overLimit: 0, denied: 0 }
  private readonly bashTrim = { overLimit: 0, trimmed: 0, linesOmitted: 0, estimatedTokensSaved: 0 }
  private readonly repeatRead = { replaced: 0, estimatedTokensSaved: 0 }
  private compactions = 0
  private hookFailures = 0

  constructor(private readonly modes: MeterModesType) {}

  recordToolOutput(toolName: string, toolOutputSize: ToolOutputSizeType): number {
    this.calls += 1
    const toolKey = this.byTool.has(toolName) || this.byTool.size < MAX_TRACKED_TOOLS ? toolName : OTHER_TOOLS_KEY
    const toolTotals = this.byTool.get(toolKey) ?? { calls: 0, bytes: 0, lines: 0, estimatedTokens: 0 }
    this.byTool.set(toolKey, {
      calls: toolTotals.calls + 1,
      bytes: toolTotals.bytes + toolOutputSize.bytes,
      lines: toolTotals.lines + toolOutputSize.lines,
      estimatedTokens: toolTotals.estimatedTokens + toolOutputSize.estimatedTokens,
    })
    return this.calls
  }

  // A releitura só é trocada por aviso uma vez seguida: se o agente pedir de novo, recebe o conteúdo (ele pode ter perdido o anterior).
  recordRead(filePath: string, range: string, content: string, callIndex: number): RepeatReadVerdictType {
    if (range) this.reads.partial += 1
    else this.reads.full += 1
    const readKey = hashText(filePath + '|' + range)
    const contentHash = hashText(content)
    const previous = this.readsByKey.get(readKey)
    const repeated = previous?.contentHash === contentHash && callIndex - previous.callIndex <= REPEAT_READ_WINDOW_CALLS
    if (repeated) this.reads.repeated += 1
    const replace = repeated && !previous.notified
    this.readsByKey.set(readKey, { contentHash, callIndex: replace ? previous.callIndex : callIndex, notified: replace })
    return { repeated, replace, previousCallIndex: previous?.callIndex }
  }

  recordReadReplaced(savedSize: ToolOutputSizeType): void {
    this.repeatRead.replaced += 1
    this.repeatRead.estimatedTokensSaved += savedSize.estimatedTokens
  }

  recordReadOverLimit(denied: boolean): void {
    this.readGate.overLimit += 1
    if (denied) this.readGate.denied += 1
  }

  recordBashOverLimit(linesOmitted: number, estimatedTokensSaved: number, trimmed: boolean): void {
    this.bashTrim.overLimit += 1
    this.bashTrim.linesOmitted += linesOmitted
    this.bashTrim.estimatedTokensSaved += estimatedTokensSaved
    if (trimmed) this.bashTrim.trimmed += 1
  }

  // Depois da compactação o modelo não tem mais as leituras antigas: o aviso de releitura deixaria o agente sem o conteúdo.
  recordCompaction(): void {
    this.compactions += 1
    this.readsByKey.clear()
  }

  recordHookFailure(): void {
    this.hookFailures += 1
  }

  buildSummary(): ToolOutputSummaryType {
    return {
      estimated: true,
      calls: this.calls,
      byTool: Object.fromEntries(this.byTool),
      reads: { ...this.reads },
      readGate: { mode: this.modes.readGate, ...this.readGate },
      bashTrim: { mode: this.modes.bashTrim, ...this.bashTrim },
      repeatRead: { mode: this.modes.repeatRead, ...this.repeatRead },
      compactions: this.compactions,
      hookFailures: this.hookFailures,
    }
  }
}

export function measureText(text: string): ToolOutputSizeType {
  const bytes = Buffer.byteLength(text, 'utf8')
  return { bytes, lines: text ? text.split('\n').length : 0, estimatedTokens: Math.ceil(bytes / BYTES_PER_ESTIMATED_TOKEN) }
}

export function hashText(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 16)
}
