import { execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { mkdir, open, realpath } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import type { AgentDefinitionType } from '../domain/agent-definition.type.js'
import { isSecretPath, SECRET_FILE_DENY_REASON, SECRET_PATH_EXCLUDE_GLOBS } from './secret-file.hook.js'
import { formatCommandOutcome, limitToolOutput, type CommandOutcomeType } from './command-output.formatter.js'

const exec = promisify(execFile)
const maxBytes = 1024 * 1024
const maxImageBytes = 8 * 1024 * 1024
const imageTypes: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }
export class CommandFailure extends Error {
  readonly exitCode?: number
  readonly interrupted?: boolean

  constructor(outcome: CommandOutcomeType) {
    super(formatCommandOutcome(outcome))
    this.exitCode = outcome.exitCode
    this.interrupted = outcome.interrupted
  }
}

// O view_image do Codex precisa do ambiente de execução, que fica desligado aqui (sem shell): sem esta ferramenta a peça visual não confere a arte.
export type CodexImageResultType = { kind: 'image'; imageUrl: string; path: string }
const file = z.object({ path: z.string().min(1) })
const pattern = z.object({ pattern: z.string().min(1) })
const secretExcludeArgs = SECRET_PATH_EXCLUDE_GLOBS.flatMap((glob) => ['-g', glob])
// Extras fixos por subcomando: o agente escolhe só a forma exata, sem argumentos livres (ex.: --output escreveria em disco).
const gitExtras: Record<string, string[]> = { diff: ['--no-ext-diff'], status: ['--short', '--branch'], log: ['--max-count=50', '--no-decorate'] }

function assertNotSecretPath(root: string, name: string) {
  if (isSecretPath(name) || isSecretPath(path.relative(root, path.resolve(root, name)))) throw new Error(SECRET_FILE_DENY_REASON)
}

function buildSandboxArgs(root: string, writable: boolean) {
  const nodeRoot = path.resolve(path.dirname(process.execPath),'..')
  return ['--die-with-parent','--new-session','--unshare-all','--ro-bind','/usr','/usr','--symlink','usr/bin','/bin','--symlink','usr/lib','/lib','--symlink','usr/lib','/lib64',
    '--proc','/proc','--dev','/dev','--tmpfs','/tmp','--ro-bind',nodeRoot,'/opt/node',writable?'--bind':'--ro-bind',root,'/workspace','--chdir','/workspace','--clearenv','--setenv','HOME','/tmp','--setenv','PATH','/opt/node/bin:/usr/bin']
}

async function scopedPath(root: string, name: string, createParents = false): Promise<string> {
  const resolved = path.resolve(root, name)
  const relative = path.relative(root, resolved)
  if (relative === '..' || relative.startsWith('..' + path.sep) || !relative) throw new Error('Expected a file inside the workspace')
  let parent = root
  for (const part of relative.split(path.sep).slice(0, -1)) {
    parent = path.join(parent, part)
    if (createParents) await mkdir(parent).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'EEXIST') throw error })
    if ((await realpath(parent)) !== parent) throw new Error('Symlink directory outside file policy')
  }
  return resolved
}

async function readText(root: string, name: string) {
  assertNotSecretPath(root, name)
  const handle = await open(await scopedPath(root, name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const info = await handle.stat()
    if (!info.isFile() || info.size > maxBytes) throw new Error('Expected a regular text file up to 1 MiB')
    return await handle.readFile('utf8')
  } finally { await handle.close() }
}

async function readImage(root: string, name: string): Promise<CodexImageResultType> {
  assertNotSecretPath(root, name)
  const mimeType = imageTypes[path.extname(name).toLowerCase()]
  if (!mimeType) throw new Error('Expected a PNG, JPEG or WebP image')
  const handle = await open(await scopedPath(root, name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const info = await handle.stat()
    if (!info.isFile() || info.size > maxImageBytes) throw new Error('Expected a regular image file up to 8 MiB')
    return { kind: 'image', imageUrl: `data:${mimeType};base64,${(await handle.readFile()).toString('base64')}`, path: name }
  } finally { await handle.close() }
}

async function writeText(root: string, name: string, content: string, replace?: { before: string; after: string }) {
  assertNotSecretPath(root, name)
  const dest = await scopedPath(root, name, !replace)
  const handle = await open(dest, constants.O_NOFOLLOW | constants.O_NONBLOCK | constants.O_RDWR | (replace ? 0 : constants.O_CREAT), 0o644)
  try {
    const info = await handle.stat()
    if (!info.isFile() || info.nlink !== 1) throw new Error('Expected a regular workspace file')
    if (replace) {
      if (info.size > maxBytes || !replace.before) throw new Error('Invalid edit')
      const original = await handle.readFile('utf8')
      const first = original.indexOf(replace.before)
      if (first < 0 || first !== original.lastIndexOf(replace.before)) throw new Error('Expected exactly one matching text')
      content = original.slice(0, first) + replace.after + original.slice(first + replace.before.length)
    }
    const bytes = Buffer.from(content)
    if (bytes.length > maxBytes) throw new Error('File too large')
    await handle.truncate(0)
    let offset = 0
    while (offset < bytes.length) offset += (await handle.write(bytes, offset, bytes.length - offset, offset)).bytesWritten
    return 'ok'
  } finally { await handle.close() }
}

export function makeCodexTools(definition: AgentDefinitionType<unknown>, root: string, skillsRoot: string) {
  const tools = new Map<string, { spec: { type: 'function'; name: string; description: string; inputSchema: unknown }; call: (args: unknown) => Promise<unknown> }>()
  function add<T>(name: string, description: string, schema: z.ZodType<T>, handler: (args: T) => Promise<unknown>) {
    tools.set(name, { spec: { type: 'function', name, description, inputSchema: z.toJSONSchema(schema) }, call: (args) => handler(schema.parse(args)) })
  }
  // Aqui não há hook de comando exato. Sem esta recusa o operador ficaria sem terminal e poderia relatar o que não rodou.
  if (definition.commandAllowlist) throw new Error('O operador da máquina só roda comandos no runtime Claude')
  const allowed = new Set(definition.allowedTools.map((rule) => rule.split('(')[0]))
  if (allowed.has('Read')) add('Read', 'Read a UTF-8 workspace file', file, ({path}) => readText(root, path))
  if (allowed.has('Read')) add('ViewImage', 'Look at a PNG, JPEG or WebP image inside the workspace (you see the image itself). Use it to check generated art.', file, ({path}) => readImage(root, path))
  for (const name of ['Glob', 'Grep']) {
    if (!allowed.has(name)) continue
    add(name, name === 'Glob' ? 'List workspace files matching a glob' : 'Search workspace file contents by regex', pattern, async ({pattern}) => {
      if (name === 'Glob' && isSecretPath(pattern)) throw new Error(SECRET_FILE_DENY_REASON)
      const args = ['--no-config', '--hidden', '-g', '!.git', '-g', '!node_modules', ...secretExcludeArgs, ...(name === 'Glob' ? ['--files', '-g', pattern] : ['-n', '--with-filename', '--null', '--max-columns', '500', '-e', pattern]), '--', '.']
      try {
        const lines = (await exec('rg', args, {cwd:root, maxBuffer:maxBytes,timeout:15000})).stdout.split('\n')
        // O --null separa o caminho do resto da linha no Grep: o filtro olha só o caminho, nunca o conteúdo.
        return name === 'Glob' ? lines.filter((line) => !isSecretPath(line)).join('\n') : lines.filter((line) => !isSecretPath(line.split('\0')[0])).map((line) => line.replace('\0', ':')).join('\n')
      }
      catch(error) { if ((error as {code?:number}).code === 1) return ''; throw new Error('Search failed or exceeded output limit') }
    })
  }
  // Escrita limitada a pastas (ex.: o QA só grava em docs/validacao/ e storage/validation/): o caminho precisa começar por uma delas.
  const writeScopes = definition.allowedTools.flatMap(rule => rule.match(/^(?:Write|Edit)\(\.\/([\w./-]+)\/\*\*\)$/)?.[1] ?? [])
  const writable = definition.allowedTools.some(t=>t==='Write(./**/*.md)'||t==='Edit(./**/*.md)')?z.object({path:z.string().endsWith('.md')}):writeScopes.length?z.object({path:z.string().refine(path=>!path.split('/').includes('..')&&writeScopes.some(scope=>path.replace(/^\.\//,'').startsWith(scope+'/')),'path outside the allowed folders')}):file
  if (allowed.has('Write')) add('Write','Create or overwrite a workspace file',writable.extend({content:z.string()}),({path,content})=>writeText(root,path,content))
  if (allowed.has('Edit')) add('Edit','Replace one unique excerpt in a workspace file',writable.extend({before:z.string().min(1),after:z.string()}),({path,before,after})=>writeText(root,path,'',{before,after}))
  const commands = definition.allowedTools.flatMap(rule => rule.match(/^Bash\((npm (?:test|run [\w-]+)):\*\)$/)?.[1] ?? [])
  if (commands.length) add('RunCommand', 'Run a declared npm script in the workspace',z.object({command:z.enum(commands as [string,...string[]])}),async ({command})=>{
    const args = [...buildSandboxArgs(root, allowed.has('Write')),'--',...command.split(' ')]
    try { const {stdout,stderr}=await exec('bwrap',args,{timeout:120000,maxBuffer:maxBytes});return formatCommandOutcome({exitCode:0,output:stdout+stderr}) }
    catch(error) {
      // Tempo esgotado ou saída acima do maxBuffer matam o processo: sem código de saída, o resultado não foi verificado.
      const failure=error as {stdout?:string;stderr?:string;code?:number|string;killed?:boolean}
      const interrupted=Boolean(failure.killed)||failure.code==='ERR_CHILD_PROCESS_STDIO_MAXBUFFER'
      throw new CommandFailure({exitCode:typeof failure.code==='number'?failure.code:undefined,interrupted,output:(failure.stdout || '')+(failure.stderr || 'Command failed')})
    }
  })
  const gitCommands = definition.allowedTools.flatMap(rule => rule.match(/^Bash\((git (?:diff|status|log)):\*\)$/)?.[1] ?? [])
  if (gitCommands.length) add('GitCommand','Run a read-only git command in the workspace',z.object({command:z.enum(gitCommands as [string,...string[]])}),async ({command})=>{
    const subcommand = command.split(' ')[1]
    const args = [...buildSandboxArgs(root, false),'--setenv','GIT_PAGER','cat','--setenv','PAGER','cat','--setenv','GIT_OPTIONAL_LOCKS','0','--setenv','GIT_CONFIG_NOSYSTEM','1','--setenv','GIT_TERMINAL_PROMPT','0',
      '--','git','--no-pager','-c','safe.directory=/workspace','-c','color.ui=never',subcommand,...gitExtras[subcommand]]
    try { return limitToolOutput((await exec('bwrap',args,{timeout:30000,maxBuffer:maxBytes})).stdout) }
    catch { throw new Error('git failed or this workspace is not a git repository') }
  })
  const domains = definition.allowedTools.flatMap(rule=>rule.match(/^WebFetch\(domain:([^()]+)\)$/)?.[1]??[])
  if(domains.length) add('WebFetch','Read an HTTPS page from one of the agent’s declared domains',z.object({url:z.url()}),async ({url})=>{
    const target=new URL(url)
    if(target.protocol!=='https:' || target.username || target.password || target.port || !domains.includes(target.hostname)) throw new Error('Domain not allowed')
    const response=await fetch(target,{redirect:'error',signal:AbortSignal.timeout(15000)})
    if(!response.ok || !response.body) throw new Error('Web request failed')
    const chunks:Buffer[]=[]
    let size=0
    for await(const chunk of response.body){size+=chunk.length;if(size>maxBytes) throw new Error('Page too large');chunks.push(Buffer.from(chunk))}
    return Buffer.concat(chunks).toString('utf8')
  })
  for (const custom of definition.customTools ?? []) add(custom.name, custom.description,z.object(custom.input),input=>custom.handle(input))
  if (definition.skills?.length) {
    const skills = definition.skills
    add('Skill','Read a declared skill or one of its reference files',z.object({skill:z.enum([...skills] as [string,...string[]]),file:z.string().default('SKILL.md')}),async ({skill,file})=>readText(await realpath(path.join(skillsRoot,'skills',skill)),file))
  }
  return tools
}
