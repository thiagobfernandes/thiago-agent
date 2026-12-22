import { Logger } from '@nestjs/common'
import { HookCallback, Options } from '@anthropic-ai/claude-agent-sdk'
import { CorrelationContext } from '../../observability/context/correlation-context.js'
import { LogEventEnum } from '../../observability/logger/log-event.enum.js'
import { Operation, policies } from '../domain/operation-policy.js'

const logger = new Logger('OperationAccessHook')

const FILE_WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit'])
const COMMAND_TOOLS = new Set(['Bash'])
const WRITE_CAPABLE_TOOLS_MATCHER = [...FILE_WRITE_TOOLS, ...COMMAND_TOOLS].join('|')
const DENY_REASON = 'this task was approved as read-only: do not change files or run commands. Report what you found and what would need to change'
const DOCS_DENY_REASON = 'this task may only change documentation (.md files): report any other change it would need'

// O policy-engine já tira as ferramentas de escrita de uma operação de leitura. Este hook é a segunda barreira, no ponto de
// execução: vale com bypassPermissions e para uma ferramenta que escape da lista, e registra a negação sem o input.
// A operação é lida ao montar as opções (dentro do contexto da execução), não no callback, onde o contexto pode não chegar.
export function buildOperationAccessHooks(operation = CorrelationContext.get().policy?.operation): NonNullable<NonNullable<Options['hooks']>['PreToolUse']> {
  if (!operation) return []
  return [{ matcher: WRITE_CAPABLE_TOOLS_MATCHER, hooks: [buildDenyHook(operation)], onFailure: 'block' }]
}

export function findOperationDenial(operation: Operation | undefined, toolName: string, toolInput: unknown): string | undefined {
  if (!operation) return undefined
  const access = policies[operation]?.access
  if (access === 'write') return undefined
  if (access === 'docs') {
    if (COMMAND_TOOLS.has(toolName)) return DOCS_DENY_REASON
    return FILE_WRITE_TOOLS.has(toolName) && !extractFilePath(toolInput).endsWith('.md') ? DOCS_DENY_REASON : undefined
  }
  return FILE_WRITE_TOOLS.has(toolName) || COMMAND_TOOLS.has(toolName) ? DENY_REASON : undefined
}

function buildDenyHook(operation: Operation): HookCallback {
  return async (hookInput) => {
    if (hookInput.hook_event_name !== 'PreToolUse') return {}
    const reason = findOperationDenial(operation, hookInput.tool_name, hookInput.tool_input)
    if (!reason) return {}
    logger.warn({ event: LogEventEnum.AGENT_TOOL_DENIED, toolName: hookInput.tool_name, operation })
    return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }
  }
}

function extractFilePath(toolInput: unknown): string {
  if (typeof toolInput !== 'object' || toolInput === null) return ''
  const input = toolInput as { file_path?: unknown; notebook_path?: unknown }
  const filePath = input.file_path ?? input.notebook_path
  return typeof filePath === 'string' ? filePath : ''
}
