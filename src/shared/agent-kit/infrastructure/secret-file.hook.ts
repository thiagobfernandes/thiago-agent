import { HookCallback, Options } from '@anthropic-ai/claude-agent-sdk'
import { AgentToolNameEnum } from '../domain/agent-tool.js'

// Rede de segurança contra vazamento acidental de credenciais, não um sandbox: um caminho montado em tempo de execução ainda passa.
const ENV_FILE_NAME = '.env'
const ENV_FILE_VARIANT_PREFIX = '.env.'
const ENV_EXAMPLE_FILE_NAME = '.env.example'
const GLOB_WILDCARD_PATTERN = /[*?[{]/
const SECRET_DIRECTORY_NAMES: readonly string[] = ['.ssh', '.gnupg', '.aws', '.whatsapp-auth']
const SECRET_DIRECTORY_SEQUENCES: readonly (readonly string[])[] = [['.config', 'gh']]
const SECRET_FILE_SEQUENCES: readonly (readonly string[])[] = [
  ['.codex', 'auth.json'],
  ['.git', 'config'],
  ['.git', 'config.worktree'],
]
const SECRET_FILE_EXTENSIONS: readonly string[] = ['.pem', '.key']
const SECRET_FILE_NAMES: readonly string[] = [
  'id_rsa',
  'id_ed25519',
  'id_ecdsa',
  'id_dsa',
  'credentials.json',
  '.credentials.json',
  '.git-credentials',
  '.netrc',
  '.pgpass',
]
const HOME_PREFIX_PATTERN = /^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/
const QUOTE_PATTERN = /["'`]/g
const COMMAND_TOKEN_SEPARATOR_PATTERN = /[\s;&|<>()=`"']+/
const SECRET_FILE_TOOL_NAMES = [
  AgentToolNameEnum.READ,
  AgentToolNameEnum.WRITE,
  AgentToolNameEnum.EDIT,
  AgentToolNameEnum.GLOB,
  AgentToolNameEnum.GREP,
  AgentToolNameEnum.BASH,
] as const

// Exclusões para buscas com ripgrep (Codex). Não há glob positivo para .env.example: no rg ele vira lista branca e esconderia o resto.
export const SECRET_PATH_EXCLUDE_GLOBS: readonly string[] = [
  `!${ENV_FILE_NAME}`,
  `!${ENV_FILE_VARIANT_PREFIX}*`,
  ...SECRET_DIRECTORY_NAMES.map((secretDirectoryName) => `!${secretDirectoryName}`),
  ...SECRET_DIRECTORY_SEQUENCES.map((secretDirectorySequence) => `!**/${secretDirectorySequence.join('/')}`),
  ...SECRET_FILE_SEQUENCES.map((secretFileSequence) => `!**/${secretFileSequence.join('/')}`),
  ...SECRET_FILE_EXTENSIONS.map((secretFileExtension) => `!*${secretFileExtension}`),
  ...SECRET_FILE_NAMES.map((secretFileName) => `!${secretFileName}`),
]

export const SECRET_FILE_DENY_REASON =
  'protected file: this path may hold credentials (.env, SSH/GPG/cloud keys, tokens) and is not available to agents. Do not try another way to read, copy or change it; if the task needs it, say in your summary that the requester must handle it'

// Hooks valem mesmo com bypassPermissions, quando o SDK ignora allowedTools.
export function buildSecretFileHooks(): NonNullable<NonNullable<Options['hooks']>['PreToolUse']> {
  return [{ matcher: SECRET_FILE_TOOL_NAMES.join('|'), hooks: [denySecretFileAccess], onFailure: 'block' }]
}

export function isSecretPath(candidatePath: string): boolean {
  const pathSegments = extractPathSegments(candidatePath)
  const fileName = pathSegments.at(-1)
  if (!fileName) return false
  return (
    isEnvFileName(fileName) ||
    SECRET_FILE_NAMES.includes(fileName) ||
    SECRET_FILE_EXTENSIONS.some((secretFileExtension) => fileName.endsWith(secretFileExtension)) ||
    pathSegments.some((pathSegment) => SECRET_DIRECTORY_NAMES.includes(pathSegment)) ||
    SECRET_DIRECTORY_SEQUENCES.some((secretDirectorySequence) => hasSegmentSequence(pathSegments, secretDirectorySequence)) ||
    SECRET_FILE_SEQUENCES.some((secretFileSequence) => hasSegmentSequence(pathSegments, secretFileSequence))
  )
}

export function referencesSecretPath(command: string): boolean {
  return command.split(COMMAND_TOKEN_SEPARATOR_PATTERN).some((commandToken) => isSecretPath(commandToken))
}

const denySecretFileAccess: HookCallback = async (hookInput) => {
  if (hookInput.hook_event_name !== 'PreToolUse') return {}
  if (!isSecretToolInput(hookInput.tool_name, hookInput.tool_input)) return {}
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: SECRET_FILE_DENY_REASON } }
}

function isSecretToolInput(toolName: string, toolInput: unknown): boolean {
  if (toolName === AgentToolNameEnum.BASH) return referencesSecretPath(extractInputField(toolInput, 'command'))
  return extractCandidatePaths(toolName, toolInput).some((candidatePath) => isSecretPath(candidatePath))
}

// No Grep, `pattern` é regex de conteúdo, não caminho: só `path` e `glob` apontam para arquivos.
function extractCandidatePaths(toolName: string, toolInput: unknown): string[] {
  if (toolName === AgentToolNameEnum.GLOB) return [extractInputField(toolInput, 'pattern'), extractInputField(toolInput, 'path')]
  if (toolName === AgentToolNameEnum.GREP) return [extractInputField(toolInput, 'path'), extractInputField(toolInput, 'glob')]
  return [extractInputField(toolInput, 'file_path')]
}

function extractInputField(toolInput: unknown, fieldName: string): string {
  if (typeof toolInput !== 'object' || toolInput === null || !(fieldName in toolInput)) return ''
  const fieldValue: unknown = (toolInput as Record<string, unknown>)[fieldName]
  return typeof fieldValue === 'string' ? fieldValue : ''
}

function extractPathSegments(candidatePath: string): string[] {
  const normalizedPath = candidatePath.replace(QUOTE_PATTERN, '').replaceAll('\\', '/').trim().replace(HOME_PREFIX_PATTERN, '')
  return normalizedPath.split('/').filter(Boolean)
}

function isEnvFileName(fileName: string): boolean {
  if (fileName === ENV_FILE_NAME) return true
  if (fileName.startsWith(ENV_FILE_VARIANT_PREFIX)) return fileName !== ENV_EXAMPLE_FILE_NAME
  return fileName.startsWith(ENV_FILE_NAME) && GLOB_WILDCARD_PATTERN.test(fileName)
}

function hasSegmentSequence(pathSegments: readonly string[], segmentSequence: readonly string[]): boolean {
  return pathSegments.some((_, startIndex) => segmentSequence.every((sequenceSegment, offset) => pathSegments[startIndex + offset] === sequenceSegment))
}
