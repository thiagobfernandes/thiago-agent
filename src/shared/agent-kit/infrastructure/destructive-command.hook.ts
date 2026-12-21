import { HookCallback, Options } from '@anthropic-ai/claude-agent-sdk'
import { AgentToolNameEnum } from '../domain/agent-tool.js'

// Rede de segurança contra acidentes, não um sandbox: um comando ofuscado ainda passa. O isolamento real é AGENT_FULL_ACCESS=false.
const DESTRUCTIVE_COMMAND_PATTERNS: readonly RegExp[] = [
  /\brm\s+(?:-\S+\s+)*-(?:\w*[rR]\w*|-recursive)\s+(?:-\S+\s+)*["']?(?:\/|~|\$|\*|\.\.|\.\/?["']?(?:\s|$)|\.\/(?:\*|\.\.))/,
  /\bgit\b[^|;&\n]*\s(?:push|reset\s+--hard|clean\s+-\w*f\w*|filter-branch)\b/,
  /\bgit\b[^|;&\n]*\s(?:diff|log)\b[^|;&\n]*\s--output(?:=|\s|$)/,
  /\b(?:sudo|mkfs(?:\.\w+)?|shred)\s/,
  /\bdd\s[^|;&\n]*\bof=\/dev\//,
  /\b(?:drop\s+(?:database|schema|table)|truncate\s+table)\b/i,
  /\bdocker\s+(?:system\s+prune|volume\s+(?:rm|prune))\b/,
  /\bdocker[ -]compose\b[^|;&\n]*\bdown\b[^|;&\n]*\s(?:-v|--volumes)\b/,
  /\b(?:npm|yarn|pnpm)\s+publish\b/,
  /\b(?:curl|wget)\b[^;&\n]*\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b/,
]

const DENY_REASON = 'destructive or irreversible command: do not work around it. Finish what you can and say in your summary that the requester must run it'

// Hooks valem mesmo com bypassPermissions, quando o SDK ignora allowedTools.
export function buildDestructiveCommandHooks(): NonNullable<NonNullable<Options['hooks']>['PreToolUse']> {
  return [{ matcher: AgentToolNameEnum.BASH, hooks: [denyDestructiveCommand], onFailure: 'block' }]
}

export function isDestructiveCommand(command: string): boolean {
  return DESTRUCTIVE_COMMAND_PATTERNS.some((destructiveCommandPattern) => destructiveCommandPattern.test(command))
}

const denyDestructiveCommand: HookCallback = async (hookInput) => {
  if (hookInput.hook_event_name !== 'PreToolUse' || !isDestructiveCommand(extractCommand(hookInput.tool_input))) return {}
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: DENY_REASON } }
}

function extractCommand(toolInput: unknown): string {
  if (typeof toolInput !== 'object' || toolInput === null || !('command' in toolInput)) return ''
  return String(toolInput.command)
}
