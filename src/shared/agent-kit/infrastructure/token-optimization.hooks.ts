import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { HookCallback, HookJSONOutput, Options } from '@anthropic-ai/claude-agent-sdk'
import { Logger } from '@nestjs/common'
import { LogEventEnum } from '../../observability/logger/log-event.enum.js'
import { AgentToolNameEnum } from '../domain/agent-tool.js'
import { trimCommandOutput } from './command-output.trimmer.js'
import { buildFileOutline } from './file-outline.builder.js'
import { TokenOptimizationEnvironmentType, TokenOptimizationModeEnum } from './token-optimization-environment.schema.js'
import { measureText, ToolOutputMeter } from './tool-output.meter.js'

type HookMatchersType = NonNullable<Options['hooks']>

export type TokenOptimizationHooksType = Pick<HookMatchersType, 'PreToolUse' | 'PostToolUse' | 'PreCompact'>

export type TokenOptimizationContextType = {
  meter: ToolOutputMeter
  environment: TokenOptimizationEnvironmentType
  executionId: string
  // Rodada irrestrita (regra 09) e quem não deve ter a saída alterada: só mede.
  measureOnly: boolean
}

// O Read recusa sozinho imagem, PDF e notebook grandes de outro jeito; o gate só conta linhas de texto.
const NON_TEXT_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.ico', '.pdf', '.ipynb', '.svgz'])
const MAX_GATED_FILE_BYTES = 20 * 1024 * 1024
const SAFE_FILE_NAME_PATTERN = /[^A-Za-z0-9_-]/g
const logger = new Logger('TokenOptimizationHooks')
export const BULK_READER_TOOL_NAME = 'ler_com_leitor'

// Ordem (ADR-T02): os hooks de segurança vêm antes no PreToolUse; aqui só economia, sempre fail-open.
export function buildTokenOptimizationHooks(context: TokenOptimizationContextType): TokenOptimizationHooksType {
  const { environment, measureOnly } = context
  const readGate = !measureOnly && environment.AGENT_TOKEN_READ_GATE !== TokenOptimizationModeEnum.OFF
  return {
    PreToolUse: readGate ? [{ matcher: AgentToolNameEnum.READ, hooks: [failOpen(context, (hookInput) => gateFullRead(context, hookInput))] }] : [],
    PostToolUse: [{ hooks: [failOpen(context, (hookInput) => meterToolOutput(context, hookInput))] }],
    PreCompact: [{ hooks: [failOpen(context, async () => (context.meter.recordCompaction(), {}))] }],
  }
}

type HookInputType = Parameters<HookCallback>[0]

function failOpen(context: TokenOptimizationContextType, handle: (hookInput: HookInputType) => Promise<HookJSONOutput>): HookCallback {
  return async (hookInput) => {
    try {
      return await handle(hookInput)
    } catch (error) {
      context.meter.recordHookFailure()
      logger.warn({ event: LogEventEnum.TOKEN_HOOK_FAILED, hookEvent: hookInput.hook_event_name, error })
      return {}
    }
  }
}

async function gateFullRead(context: TokenOptimizationContextType, hookInput: HookInputType): Promise<HookJSONOutput> {
  if (hookInput.hook_event_name !== 'PreToolUse') return {}
  const readInput = toRecord(hookInput.tool_input)
  const filePath = typeof readInput.file_path === 'string' ? readInput.file_path : undefined
  if (!filePath || readInput.offset !== undefined || readInput.limit !== undefined || isGateExempt(filePath, context.environment)) return {}
  const content = await readGatedFile(path.resolve(hookInput.cwd, filePath))
  if (content === undefined) return {}
  const lineCount = content.split('\n').length
  const maxLines = context.environment.AGENT_TOKEN_READ_MAX_LINES
  if (lineCount <= maxLines) return {}
  const deny = context.environment.AGENT_TOKEN_READ_GATE === TokenOptimizationModeEnum.ON
  context.meter.recordReadOverLimit(deny)
  if (!deny) return {}
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: buildReadGateReason(lineCount, maxLines, content, filePath, context.environment.AGENT_BULK_READER_DELEGATE),
    },
  }
}

function isGateExempt(filePath: string, environment: TokenOptimizationEnvironmentType): boolean {
  if (NON_TEXT_EXTENSIONS.has(path.extname(filePath).toLowerCase())) return true
  const exemptSuffixes = environment.AGENT_TOKEN_READ_GATE_EXEMPT.split(',')
    .map((suffix) => suffix.trim())
    .filter(Boolean)
  return exemptSuffixes.some((exemptSuffix) => filePath.endsWith(exemptSuffix))
}

// Arquivo ausente, pasta ou grande demais: o próprio Read responde, o gate não opina.
async function readGatedFile(absolutePath: string): Promise<string | undefined> {
  const fileStat = await stat(absolutePath).catch(() => undefined)
  if (!fileStat?.isFile() || fileStat.size > MAX_GATED_FILE_BYTES) return undefined
  return readFile(absolutePath, 'utf8')
}

export function buildReadGateReason(lineCount: number, maxLines: number, content: string, filePath: string, readerAvailable = false): string {
  const outline = buildFileOutline(content, filePath)
  return [
    `Leitura integral recusada pelo NOUS para economizar contexto: o arquivo tem ${lineCount} linhas (limite ${maxLines} sem intervalo).`,
    'Leia só o trecho necessário com offset e limit (ex.: offset 120, limit 80), ou use Grep para achar a linha. Leitura com intervalo sempre passa.',
    ...(readerAvailable ? [`Para entender o arquivo sem trazê-lo inteiro, pergunte com ${BULK_READER_TOOL_NAME}: a resposta vem com arquivo:linha.`] : []),
    outline.length ? 'Mapa do arquivo (linha: símbolo):' : 'Sem símbolos reconhecidos; use Grep para localizar o trecho.',
    ...outline,
  ].join('\n')
}

async function meterToolOutput(context: TokenOptimizationContextType, hookInput: HookInputType): Promise<HookJSONOutput> {
  if (hookInput.hook_event_name !== 'PostToolUse') return {}
  const outputText = extractOutputText(hookInput.tool_name, hookInput.tool_response)
  const outputSize = measureText(outputText)
  const callIndex = context.meter.recordToolOutput(hookInput.tool_name, outputSize)
  if (hookInput.tool_name === AgentToolNameEnum.READ) return handleRead(context, hookInput.tool_input, hookInput.tool_response, callIndex)
  if (hookInput.tool_name === AgentToolNameEnum.BASH) return handleBash(context, hookInput.tool_response, hookInput.tool_use_id)
  return {}
}

function handleRead(context: TokenOptimizationContextType, toolInput: unknown, toolResponse: unknown, callIndex: number): HookJSONOutput {
  const readResponse = toRecord(toolResponse)
  const file = toRecord(readResponse.file)
  if (readResponse.type !== 'text' || typeof file.content !== 'string' || typeof file.filePath !== 'string') return {}
  const readInput = toRecord(toolInput)
  const range = readInput.offset !== undefined || readInput.limit !== undefined ? JSON.stringify([readInput.offset, readInput.limit]) : ''
  const verdict = context.meter.recordRead(file.filePath, range, file.content, callIndex)
  const replace = verdict.replace && !context.measureOnly && context.environment.AGENT_TOKEN_REPEAT_READ === TokenOptimizationModeEnum.ON
  if (!replace) return {}
  context.meter.recordReadReplaced(measureText(file.content))
  const notice = `[Conteúdo idêntico ao da leitura feita na chamada ${verdict.previousCallIndex} desta sessão: o arquivo não mudou desde então. Use o que já foi lido. Se não tiver mais esse conteúdo, leia de novo e ele virá completo.]`
  return { hookSpecificOutput: { hookEventName: 'PostToolUse', updatedToolOutput: { ...readResponse, file: { ...file, content: notice } } } }
}

async function handleBash(context: TokenOptimizationContextType, toolResponse: unknown, toolUseId: string): Promise<HookJSONOutput> {
  const bashResponse = toRecord(toolResponse)
  if (typeof bashResponse.stdout !== 'string' || typeof bashResponse.stderr !== 'string') return {}
  const maxLines = context.environment.AGENT_TOKEN_BASH_MAX_LINES
  const preview = [bashResponse.stdout, bashResponse.stderr].map((stream) => trimCommandOutput(stream, maxLines))
  if (!preview.some(Boolean)) return {}
  const trim = !context.measureOnly && context.environment.AGENT_TOKEN_BASH_TRIM === TokenOptimizationModeEnum.ON
  const fullOutputPath = trim ? await saveFullOutput(context, toolUseId, bashResponse.stdout, bashResponse.stderr) : undefined
  const [stdout, stderr] = [bashResponse.stdout, bashResponse.stderr].map((stream) => trimCommandOutput(stream, maxLines, fullOutputPath))
  const original = measureText(bashResponse.stdout + bashResponse.stderr)
  const trimmed = measureText((stdout?.text ?? bashResponse.stdout) + (stderr?.text ?? bashResponse.stderr))
  context.meter.recordBashOverLimit((stdout?.linesOmitted ?? 0) + (stderr?.linesOmitted ?? 0), original.estimatedTokens - trimmed.estimatedTokens, trim)
  if (!trim) return {}
  return {
    hookSpecificOutput: {
      hookEventName: 'PostToolUse',
      updatedToolOutput: { ...bashResponse, stdout: stdout?.text ?? bashResponse.stdout, stderr: stderr?.text ?? bashResponse.stderr },
    },
  }
}

// A saída inteira fica em disco só durante a execução (o runtime apaga a pasta no fim), para o agente ler o trecho omitido.
async function saveFullOutput(context: TokenOptimizationContextType, toolUseId: string, stdout: string, stderr: string): Promise<string> {
  const directory = path.resolve(process.cwd(), context.environment.AGENT_TOKEN_OUTPUTS_PATH, context.executionId.replace(SAFE_FILE_NAME_PATTERN, ''))
  await mkdir(directory, { recursive: true })
  const fullOutputPath = path.join(directory, `${toolUseId.replace(SAFE_FILE_NAME_PATTERN, '') || 'output'}.log`)
  await writeFile(fullOutputPath, stderr ? `${stdout}\n--- stderr ---\n${stderr}` : stdout, { mode: 0o600 })
  return fullOutputPath
}

export function extractOutputText(toolName: string, toolResponse: unknown): string {
  if (typeof toolResponse === 'string') return toolResponse
  const response = toRecord(toolResponse)
  if (toolName === AgentToolNameEnum.BASH && typeof response.stdout === 'string')
    return response.stdout + (typeof response.stderr === 'string' ? response.stderr : '')
  const file = toRecord(response.file)
  if (toolName === AgentToolNameEnum.READ && typeof file.content === 'string') return file.content
  return JSON.stringify(toolResponse ?? '')
}

function toRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {}
}
