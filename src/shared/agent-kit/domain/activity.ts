import { createHash } from 'node:crypto'

export type Phase = 'dropped' | 'output' | 'requested' | 'running' | 'success' | 'failed' | 'canceled' | 'unknown'
export type Observation = {
  id: string
  phase: Phase
  tool?: string
  input?: unknown
  output?: unknown
  range?: { start: unknown; count: unknown }
  exitCode?: unknown
}
const tools = new Set([
  'Read',
  'Write',
  'Edit',
  'Glob',
  'Grep',
  'Bash',
  'RunCommand',
  'GitCommand',
  'Skill',
  'WebSearch',
  'WebFetch',
  'ViewImage',
  'MCP',
  'image_generation',
  'Patch',
])
const file = /^(?:src|test|tests|docs)\/(?:[a-z][a-z-]{0,30}\/){0,6}[a-z][a-z.-]{0,55}\.(?:tsx?|jsx?|py|css|md|sql)$/
const sensitive = /secret|token|key|auth|private|cookie|pass|user|client|credential|personal|env|config|session|prompt/i
const command = /^(?:npm (?:test|run (?:build|lint|typecheck|test:e2e))|git (?:status|diff|log))$/
const summary = /^\s*(?:Tests|Test Files|Suites)\s*:?\s*\d{1,5} (?:passed|failed|skipped)(?: \(\d{1,5}\))?\s*$/
const safeLine = /^[ \t]*(?:(?:export )?(?:const|let) (?:enabled|active|count|limit|value|total|ready) = |return )(?:true|false|null|\d{1,4});?$/
function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}
export function activity(o: Observation) {
  const args = object(o.input)
  const raw = args.path ?? args.file_path
  const path =
    ['Read', 'Edit', 'Write', 'Patch'].includes(o.tool ?? '') && typeof raw === 'string' && raw.length <= 128 && file.test(raw) && !sensitive.test(raw)
      ? raw
      : undefined
  const tool = o.tool && tools.has(o.tool) ? o.tool : 'Ferramenta'
  const cmd = ['Bash', 'RunCommand', 'GitCommand'].includes(tool) && typeof args.command === 'string' && command.test(args.command) ? args.command : undefined
  const before = args.before ?? args.old_string,
    after = args.after ?? args.new_string
  const diff =
    path &&
    ((o.phase === 'requested' && tool === 'Edit') || (o.phase === 'success' && tool === 'Patch')) &&
    typeof before === 'string' &&
    typeof after === 'string' &&
    before.length < 150 &&
    after.length < 150 &&
    safeLine.test(before) &&
    safeLine.test(after)
      ? '-' + before + '\n+' + after
      : undefined
  const output = typeof o.output === 'string' ? o.output.slice(-30000) : ''
  const result = cmd
    ? output
        .split('\n')
        .filter((line) => line.length < 100 && summary.test(line))
        .slice(-6)
        .join('\n')
    : undefined
  const exitCode = typeof o.exitCode === 'number' && Number.isInteger(o.exitCode) && Math.abs(o.exitCode) < 256 ? o.exitCode : undefined
  const text = typeof o.output === 'string' ? o.output : ''
  const read = tool === 'Read' && path && o.phase === 'success'
  const count = o.range?.count
  const start = o.range?.start
  const lines =
    read && typeof count === 'number' && Number.isSafeInteger(count) && count >= 0
      ? count
      : read && text
        ? text.split('\n').length - Number(text.endsWith('\n'))
        : undefined
  const firstLine = lines && typeof start === 'number' && Number.isSafeInteger(start) && start > 0 ? start : undefined
  const call = createHash('sha256').update(o.id).digest('hex').slice(0, 32)
  return {
    call,
    phase: o.phase,
    details: { tool, path, cmd, diff, result, truncated: Boolean(cmd && output && result !== output.trim()), lines, firstLine, exitCode },
  }
}
