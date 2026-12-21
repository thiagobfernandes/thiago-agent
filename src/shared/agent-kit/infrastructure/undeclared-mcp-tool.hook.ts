import { HookCallback, Options } from '@anthropic-ai/claude-agent-sdk'

const MCP_TOOL_MATCHER = 'mcp__.*'
const MCP_NAME_SEPARATOR = '__'

// Com bypassPermissions o SDK ignora allowedTools, mas hooks continuam valendo: é o que impede o agente de chamar
// uma ferramenta MCP que ele não declarou (ex: exclusões do tbfernandes), mesmo com acesso total.
export function buildUndeclaredMcpToolHooks(allowedTools: readonly string[]): NonNullable<NonNullable<Options['hooks']>['PreToolUse']> {
  return [{ matcher: MCP_TOOL_MATCHER, hooks: [buildDenyHook(allowedTools)], onFailure: 'block' }]
}

export function isDeclaredMcpTool(toolName: string, allowedTools: readonly string[]): boolean {
  return allowedTools.some((allowedTool) => allowedTool === toolName || isServerRuleFor(allowedTool, toolName))
}

// 'mcp__arxiv' libera o servidor inteiro; 'mcp__arxiv__search' libera só essa ferramenta.
function isServerRuleFor(allowedTool: string, toolName: string): boolean {
  const isServerRule = allowedTool.split(MCP_NAME_SEPARATOR).length === 2
  return isServerRule && toolName.startsWith(`${allowedTool}${MCP_NAME_SEPARATOR}`)
}

function buildDenyHook(allowedTools: readonly string[]): HookCallback {
  return async (hookInput) => {
    if (hookInput.hook_event_name !== 'PreToolUse' || isDeclaredMcpTool(hookInput.tool_name, allowedTools)) return {}
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: `${hookInput.tool_name} is not declared for this agent`,
      },
    }
  }
}
