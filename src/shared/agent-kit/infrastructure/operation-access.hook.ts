import { Logger } from '@nestjs/common'
import { HookCallback, Options } from '@anthropic-ai/claude-agent-sdk'
import { CorrelationContext } from '../../observability/context/correlation-context.js'
import { LogEventEnum } from '../../observability/logger/log-event.enum.js'
import { ExecutionRestrictionRegistry } from '../application/execution-restriction.registry.js'
import { isValidationPath, Operation, policies } from '../domain/operation-policy.js'

const logger = new Logger('OperationAccessHook')

const FILE_WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit'])
const COMMAND_TOOLS = new Set(['Bash'])
const WRITE_CAPABLE_TOOLS_MATCHER = [...FILE_WRITE_TOOLS, ...COMMAND_TOOLS].join('|')
const DENY_REASON = 'this task was approved as read-only: do not change files or run commands. Report what you found and what would need to change'
const DOCS_DENY_REASON = 'this task may only change documentation (.md files): report any other change it would need'
const TEST_DENY_REASON =
  'this validation task may only write its report in docs/validacao/ and test files in storage/validation/: report any defect instead of fixing it'
const WITHDRAWN_DENY_REASON = 'the owner withdrew permission to change this repository during the task: do not touch it and report what would be needed there'

type AccessContextType = { operation: Operation; executionTaskId?: string; withdrawnRepositories: string[]; fullAccess: boolean }

// O policy-engine já tira as ferramentas de escrita de uma operação de leitura. Este hook é a segunda barreira, no ponto de
// execução: vale com bypassPermissions e para uma ferramenta que escape da lista, e registra a negação sem o input.
// A operação é lida ao montar as opções (dentro do contexto da execução), não no callback, onde o contexto pode não chegar.
// Repositórios retirados pelo dono valem pela política (gravada na demanda) e pelo registro do processo (pedido feito com a
// execução já rodando), lido a cada chamada.
// Com acesso total (AGENT_FULL_ACCESS) a operação deixa de limitar ferramentas, mas o repositório retirado pelo dono continua negado.
export function buildOperationAccessHooks(
  operation = CorrelationContext.get().policy?.operation,
  fullAccess = false,
): NonNullable<NonNullable<Options['hooks']>['PreToolUse']> {
  if (!operation) return []
  const correlation = CorrelationContext.get()
  const accessContext = {
    operation,
    executionTaskId: correlation.taskId,
    withdrawnRepositories: correlation.policy?.withdrawnRepositories ?? [],
    fullAccess,
  }
  return [{ matcher: WRITE_CAPABLE_TOOLS_MATCHER, hooks: [buildDenyHook(accessContext)], onFailure: 'block' }]
}

export function findOperationDenial(operation: Operation | undefined, toolName: string, toolInput: unknown): string | undefined {
  if (!operation) return undefined
  const access = policies[operation]?.access
  if (access === 'write') return undefined
  if (access === 'test') return FILE_WRITE_TOOLS.has(toolName) && !isValidationPath(extractFilePath(toolInput)) ? TEST_DENY_REASON : undefined
  if (access === 'docs') {
    if (COMMAND_TOOLS.has(toolName)) return DOCS_DENY_REASON
    return FILE_WRITE_TOOLS.has(toolName) && !extractFilePath(toolInput).endsWith('.md') ? DOCS_DENY_REASON : undefined
  }
  return FILE_WRITE_TOOLS.has(toolName) || COMMAND_TOOLS.has(toolName) ? DENY_REASON : undefined
}

// Rede de segurança por texto, como os outros hooks: caminho com o repositório como pasta, comando que cita o repositório ou
// que roda dentro dele. Não é sandbox.
export function findWithdrawnDenial(withdrawnRepositories: string[], toolName: string, toolInput: unknown, cwd?: string): string | undefined {
  if (!withdrawnRepositories.length) return undefined
  const touched = (text: string) => withdrawnRepositories.some((repository) => isRepositoryMentioned(text, repository))
  if (FILE_WRITE_TOOLS.has(toolName)) return touched(extractFilePath(toolInput)) ? WITHDRAWN_DENY_REASON : undefined
  if (COMMAND_TOOLS.has(toolName)) return touched(extractCommand(toolInput)) || touched(cwd ?? '') ? WITHDRAWN_DENY_REASON : undefined
  return undefined
}

function buildDenyHook({ operation, executionTaskId, withdrawnRepositories, fullAccess }: AccessContextType): HookCallback {
  return async (hookInput) => {
    if (hookInput.hook_event_name !== 'PreToolUse') return {}
    const withdrawn = [...withdrawnRepositories, ...ExecutionRestrictionRegistry.findWithdrawn(executionTaskId)]
    const reason =
      (fullAccess ? undefined : findOperationDenial(operation, hookInput.tool_name, hookInput.tool_input)) ??
      findWithdrawnDenial(withdrawn, hookInput.tool_name, hookInput.tool_input, hookInput.cwd)
    if (!reason) return {}
    logger.warn({ event: LogEventEnum.AGENT_TOOL_DENIED, toolName: hookInput.tool_name, operation })
    return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } }
  }
}

function isRepositoryMentioned(text: string, repository: string): boolean {
  const escaped = repository.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp('(?:^|[^A-Za-z0-9._-])' + escaped + '(?:$|[^A-Za-z0-9._-])').test(text)
}

function extractCommand(toolInput: unknown): string {
  if (typeof toolInput !== 'object' || toolInput === null) return ''
  const command = (toolInput as { command?: unknown }).command
  return typeof command === 'string' ? command : ''
}

function extractFilePath(toolInput: unknown): string {
  if (typeof toolInput !== 'object' || toolInput === null) return ''
  const input = toolInput as { file_path?: unknown; notebook_path?: unknown }
  const filePath = input.file_path ?? input.notebook_path
  return typeof filePath === 'string' ? filePath : ''
}
