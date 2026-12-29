import path from 'node:path'
import { MachineCommandRiskEnum as Risk } from './enums/machine-command-risk.enum.js'

export type MachineCommandAssessmentType = { risk: Risk; reason?: string }

type AssessScopeType = {
  workspacePath: string
  // false em projeto profissional, documentação e validação: lá só leitura do git roda sem perguntar.
  autonomous: boolean
}

const SHELL_SYNTAX = /[;&|<>`$(){}[\]\\*?!#"']|(?:^|\s)~/
// Da esquerda para a direita, como o shell lê: nada expande dentro destes trechos.
const LITERAL_QUOTE = /'[^']*'|"[^"$`\\!]*"/g
const QUOTE_MARK = '\uE000'
const GLUED_QUOTE = /\S\uE000|\uE000\S/
const CONTROL_CHARACTERS = /\p{Cc}/u
const TOKEN = /"([^"]*)"|'([^']*)'|(\S+)/g
// Derrubaria o próprio sistema no meio da tarefa. Quem reinicia é o dono, pelo James.
const SELF_CONTROL = /\bpm2\b|\brestart\.sh\b|\bself-deploy\.sh\b|\bthiago-agent-(?:postgres|redis)\b/
const REF_NAME = /^[A-Za-z0-9][\w./-]*$/
const PACKAGE_NAME = /^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(?:@[\w.^-]+)?$/i
const INSTALL_FLAGS = new Set([
  '-D',
  '--save-dev',
  '-E',
  '--save-exact',
  '--no-audit',
  '--no-fund',
  '--ignore-scripts',
  '--dev',
  '--exact',
  '--frozen-lockfile',
])
const FETCH_FLAGS = new Set(['--all', '--prune', '--tags', '-p', '-q'])
const COMMIT_FLAGS = new Set(['-m', '-a', '-am', '-q'])
const GIT_READ_COMMANDS = new Set(['status', 'log', 'diff', 'show'])
// Escrevem em disco ou chamam programa externo a partir de um comando de leitura.
const UNSAFE_READ_FLAG = /^(?:--output|-o|--ext-diff|--textconv)/
const INSTALLERS: Readonly<Record<string, ReadonlySet<string>>> = {
  npm: new Set(['install', 'i', 'ci', 'add']),
  yarn: new Set(['install', 'add']),
  pnpm: new Set(['install', 'i', 'add']),
}

const OWNER_REASON = 'sai da pasta da tarefa, sai da máquina ou não tem volta garantida'

// Lista do que passa sem perguntar; todo o resto é do dono. Comando desconhecido nunca vira rotina.
export function assessMachineCommand(command: string, { workspacePath, autonomous }: AssessScopeType): MachineCommandAssessmentType {
  if (!command.trim() || CONTROL_CHARACTERS.test(command)) return { risk: Risk.REFUSED, reason: 'cada comando precisa ser uma linha só, não vazia' }
  if (SELF_CONTROL.test(command)) return { risk: Risk.REFUSED, reason: 'reiniciar ou parar o próprio sistema é com o dono, mandando "reinicia" ao James' }
  if (isGitRead(command)) return { risk: Risk.ROUTINE }
  if (autonomous && isRoutine(command, workspacePath)) return { risk: Risk.ROUTINE }
  return { risk: Risk.OWNER, reason: OWNER_REASON }
}

export function assessMachineCommands(commands: readonly string[], assessScope: AssessScopeType): MachineCommandAssessmentType {
  const assessments = commands.map((command) => assessMachineCommand(command, assessScope))
  return assessments.find(({ risk }) => risk === Risk.REFUSED) ?? assessments.find(({ risk }) => risk === Risk.OWNER) ?? { risk: Risk.ROUTINE }
}

export function isInstallCommand(command: string): boolean {
  const [program, action] = splitCommand(command) ?? []
  return Boolean(program && action && INSTALLERS[program]?.has(action))
}

function isGitRead(command: string): boolean {
  const [program, action, ...parameters] = splitCommand(command) ?? []
  return program === 'git' && GIT_READ_COMMANDS.has(action) && !parameters.some((parameter) => UNSAFE_READ_FLAG.test(parameter))
}

function isRoutine(command: string, workspacePath: string): boolean {
  const [program, ...parameters] = splitCommand(command) ?? []
  if (program === 'git') return isRoutineGit(parameters)
  if (program === 'mkdir') return isRoutineMkdir(parameters, workspacePath)
  return isInstallCommand(command) && parameters.slice(1).every((parameter) => INSTALL_FLAGS.has(parameter) || PACKAGE_NAME.test(parameter))
}

function isRoutineGit([action, ...parameters]: string[]): boolean {
  if (action === 'add') return parameters.length > 0 && parameters.every((parameter) => parameter === '-A' || parameter === '.' || isInnerPath(parameter))
  if (action === 'commit') return isRoutineCommit(parameters)
  if (action === 'fetch') return parameters.every((parameter) => FETCH_FLAGS.has(parameter) || REF_NAME.test(parameter))
  if (action === 'branch') return parameters.length === 1 && REF_NAME.test(parameters[0])
  return false
}

// Só "-m mensagem": emenda, autor trocado e gancho pulado ficam com o dono.
function isRoutineCommit(parameters: string[]): boolean {
  return parameters.length > 0 && parameters.every((parameter, index) => COMMIT_FLAGS.has(parameter) || /^-(?:a)?m$/.test(parameters[index - 1] ?? ''))
}

function isRoutineMkdir(parameters: string[], workspacePath: string): boolean {
  const directories = parameters.filter((parameter) => parameter !== '-p')
  return directories.length > 0 && directories.every((directory) => !directory.startsWith('-') && isInsideWorkspace(directory, workspacePath))
}

function isInnerPath(filePath: string): boolean {
  return !filePath.startsWith('-') && !path.isAbsolute(filePath) && !filePath.split('/').includes('..')
}

function isInsideWorkspace(filePath: string, workspacePath: string): boolean {
  const relative = path.relative(workspacePath, path.resolve(workspacePath, filePath))
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative) && relative.split(path.sep)[0] !== '.git'
}

// undefined quando há sintaxe de shell (ou aspas coladas numa palavra): o comando faria mais do que as palavras mostram.
function splitCommand(command: string): string[] | undefined {
  const outsideQuotes = command.replace(LITERAL_QUOTE, QUOTE_MARK)
  if (SHELL_SYNTAX.test(outsideQuotes) || GLUED_QUOTE.test(outsideQuotes)) return undefined
  return [...command.matchAll(TOKEN)].map((match) => match[1] ?? match[2] ?? match[3])
}
