import { HookCallback, Options } from '@anthropic-ai/claude-agent-sdk'
import { AgentToolNameEnum } from '../domain/agent-tool.js'

// Conferências que não mudam nada: o operador precisa delas para dizer o resultado real.
export const VERIFICATION_COMMANDS: readonly string[] = [
  'git status',
  'git status --short',
  'git log --oneline -5',
  'git diff --stat',
  'git branch --show-current',
  'ls',
  'ls -la',
  'npm ls --depth=0',
]

const DENY_REASON =
  'this command was not in the validated request: run only the listed commands, exactly as written. If one fails, report the error instead of trying another'

export function buildExactCommandHooks(commandAllowlist: readonly string[]): NonNullable<NonNullable<Options['hooks']>['PreToolUse']> {
  return [{ matcher: AgentToolNameEnum.BASH, hooks: [buildDenyHook(commandAllowlist)], onFailure: 'block' }]
}

export function isListedCommand(command: string, commandAllowlist: readonly string[]): boolean {
  const normalized = command.trim()
  return commandAllowlist.includes(normalized) || VERIFICATION_COMMANDS.includes(normalized)
}

function buildDenyHook(commandAllowlist: readonly string[]): HookCallback {
  return async (hookInput) => {
    if (hookInput.hook_event_name !== 'PreToolUse' || isListedCommand(extractCommand(hookInput.tool_input), commandAllowlist)) return {}
    return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: DENY_REASON } }
  }
}

function extractCommand(toolInput: unknown): string {
  if (typeof toolInput !== 'object' || toolInput === null || !('command' in toolInput)) return ''
  return String(toolInput.command)
}
