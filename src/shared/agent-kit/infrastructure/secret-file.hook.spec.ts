import type { HookInput } from '@anthropic-ai/claude-agent-sdk'
import { buildSecretFileHooks, isSecretPath, referencesSecretPath } from './secret-file.hook.js'

describe('isSecretPath', () => {
  it.each([
    '.env',
    '/repo/.env',
    '.env.local',
    '.env.production',
    '.env*',
    '**/.env*',
    '~/.ssh/id_rsa',
    '/home/u/.ssh/config',
    '/home/u/.ssh/',
    '$HOME/.gnupg/pubring.kbx',
    '${HOME}/.gnupg',
    '~/.aws/credentials',
    '/home/u/.config/gh/hosts.yml',
    '/home/u/.config/gh',
    'certs/server.pem',
    'tls/private.key',
    'id_ed25519',
    'credentials.json',
    '/home/u/.claude/.credentials.json',
    '~/.git-credentials',
    '~/.netrc',
    '~/.codex/auth.json',
    '.whatsapp-auth/creds.json',
    '"C:\\Users\\u\\.ssh\\id_rsa"',
    '~/.ssh',
    '.pgpass',
    'id_rsa',
    '/home/u/.whatsapp-auth',
    'src/.env.test',
  ])('should block "%s" when the path may hold credentials', (candidatePath) => {
    expect(isSecretPath(candidatePath)).toBe(true)
  })

  it.each([
    '.env.example',
    '/repo/.env.example',
    'src/main.ts',
    'src/shared/infrastructure/configuration/environment.configuration.ts',
    'anthropic-environment.schema.ts',
    'docs/env.md',
    'id_rsa.pub',
    'package.json',
    'auth.json',
    'src/keys.ts',
    'README.md',
    'src/env.ts',
    '',
  ])('should allow "%s" when the path is a common file', (candidatePath) => {
    expect(isSecretPath(candidatePath)).toBe(false)
  })
})

describe('referencesSecretPath', () => {
  it.each([
    'cat .env',
    'grep TOKEN .env.local',
    'cp ~/.ssh/id_rsa /tmp/k',
    'head -n 5 "$HOME/.aws/credentials"',
    'tail .env',
    'less certs/a.pem',
    'source .env && npm start',
    'ls ~/.gnupg',
    'cp .env.example .env',
    'node -e "x" < .env',
    'FILE=.env npm start',
    'cat ~/.codex/auth.json',
    'ls .whatsapp-auth',
    'cat ~/.netrc',
  ])('should block "%s" when the command cites a protected path', (command) => {
    expect(referencesSecretPath(command)).toBe(true)
  })

  it.each(['cat .env.example', 'cat README.md', 'npm test', 'git diff', 'grep -r env src'])(
    'should allow "%s" when the command cites no protected path',
    (command) => {
      expect(referencesSecretPath(command)).toBe(false)
    },
  )
})

describe('buildSecretFileHooks', () => {
  const signal = new AbortController().signal

  async function callHook(toolName: string, toolInput: Record<string, unknown>) {
    const [hookMatcher] = buildSecretFileHooks()
    const hookInput = { hook_event_name: 'PreToolUse', tool_name: toolName, tool_input: toolInput } as HookInput
    return hookMatcher.hooks[0](hookInput, undefined, { signal })
  }

  it('should register a blocking hook when built', () => {
    const [hookMatcher] = buildSecretFileHooks()

    expect(hookMatcher).toMatchObject({ matcher: 'Read|Write|Edit|Glob|Grep|Bash', onFailure: 'block' })
  })

  it.each([
    ['Read', { file_path: '/repo/.env' }, '/repo/.env'],
    ['Write', { file_path: '/repo/.env.local', content: 'x' }, '/repo/.env.local'],
    ['Edit', { file_path: 'certs/a.pem', old_string: 'a', new_string: 'b' }, 'certs/a.pem'],
    ['Bash', { command: 'cat ~/.ssh/id_rsa' }, '~/.ssh/id_rsa'],
    ['Glob', { pattern: '**/.env*' }, '**/.env*'],
    ['Grep', { pattern: 'x', path: '/home/u/.aws' }, '/home/u/.aws'],
    ['Grep', { pattern: 'x', glob: '*.key' }, '*.key'],
    ['Glob', { pattern: 'src/**', path: '/home/u/.ssh' }, '/home/u/.ssh'],
    ['Bash', { command: 'cp .env.example .env' }, 'cp .env.example .env'],
  ])('should deny %s without revealing the path when the input touches a protected path', async (toolName, toolInput, protectedPath) => {
    const hookOutput = await callHook(toolName, toolInput)

    expect(hookOutput).toMatchObject({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny' } })
    expect(JSON.stringify(hookOutput)).not.toContain(protectedPath)
    expect(JSON.stringify(hookOutput)).toContain('protected file')
  })

  it.each([
    ['Read', { file_path: '/repo/.env.example' }],
    ['Write', { file_path: 'src/a.ts', content: 'x' }],
    ['Grep', { pattern: '.env' }],
    ['Bash', { command: 'npm test' }],
    ['Glob', { pattern: 'src/**/*.ts' }],
    ['Edit', { file_path: 'src/main.ts', old_string: 'a', new_string: 'b' }],
  ])('should allow %s when the input touches no protected path', async (toolName, toolInput) => {
    const hookOutput = await callHook(toolName, toolInput)

    expect(hookOutput).toEqual({})
  })
})
