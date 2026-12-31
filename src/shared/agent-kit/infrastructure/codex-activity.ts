import { z } from 'zod'
import { activity, type Observation } from '../domain/activity.js'
const itemSchema = z.object({
  type: z.enum(['commandExecution', 'fileChange', 'mcpToolCall']),
  id: z.string(),
  status: z.string(),
  command: z.string().optional(),
  aggregatedOutput: z.string().nullish(),
  exitCode: z.number().nullish(),
  changes: z.array(z.object({ path: z.string(), diff: z.string().optional() })).optional(),
})
// Dynamic tools are observed around tool.call only. Never accumulate arbitrary output fragments.
export function codexActivity(emit?: (event: Observation) => void) {
  const commands = new Map<string, string>()
  return (method: string | undefined, params: Record<string, unknown>) => {
    if (!emit) return
    if (method === 'item/commandExecution/outputDelta') {
      const { itemId, delta } = params
      if (typeof itemId !== 'string' || typeof delta !== 'string' || !commands.has(itemId)) return
      const complete = delta.slice(-8192).split('\n').slice(1, -1).join('\n')
      const event: Observation = { id: itemId, phase: 'output', tool: 'Bash', input: { command: commands.get(itemId) }, output: complete }
      if (activity(event).details.result) {
        emit(event)
        commands.delete(itemId)
      }
      return
    }
    if (method !== 'item/started' && method !== 'item/completed') return
    const parsed = itemSchema.safeParse(params.item)
    if (!parsed.success) return
    const item = parsed.data
    const patch = item.changes?.length === 1 ? item.changes[0] : undefined
    const lines = patch?.diff && patch.diff.length <= 16000 ? patch.diff.split('\n') : []
    const removed = lines.filter((line) => line.startsWith('-') && !line.startsWith('---'))
    const added = lines.filter((line) => line.startsWith('+') && !line.startsWith('+++'))
    const pair = removed.length === 1 && added.length === 1
    const event: Observation = {
      id: item.id,
      tool: item.type === 'commandExecution' ? 'Bash' : item.type === 'fileChange' ? 'Patch' : 'MCP',
      input: {
        before: pair ? removed[0].slice(1) : undefined,
        after: pair ? added[0].slice(1) : undefined,
        command: item.command,
        path: item.changes?.length === 1 ? item.changes[0].path : undefined,
      },
      output: item.aggregatedOutput,
      exitCode: item.exitCode,
      phase:
        method === 'item/started'
          ? 'running'
          : item.status === 'completed' && !item.exitCode
            ? 'success'
            : ['declined', 'cancelled', 'canceled', 'interrupted'].includes(item.status)
              ? 'canceled'
              : 'failed',
    }
    if (method === 'item/completed') commands.delete(item.id)
    else if (commands.size < 64) {
      const cmd = activity(event).details.cmd
      if (cmd) commands.set(item.id, cmd)
    }
    emit(event)
  }
}
