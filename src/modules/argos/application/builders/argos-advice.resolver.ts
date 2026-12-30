import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { requiresSpecificApproval } from '../../../../shared/agent-kit/domain/operation-policy.js'

// Assunto que é do dono mesmo que o modelo diga o contrário. Errar para mais só faz a pergunta chegar a ele.
const OWNER_MATTER =
  /\b(?:autoriz\w*|aprov\w*|permiss\w*|credencia\w*|senhas?|chaves? de api|api keys?|instal\w*|custos?|gastos?|gastar|orcamento|prazos?|prioridade|licencas?|contrat\w*)\b/
const SCRIPT_INTENT = /\b(?:comando|script|como (?:rod\w*|execut\w*|test\w*|compil\w*|format\w*)|rod\w*|execut\w*)\b/
// Ordem importa: a primeira intenção que casar escolhe o script.
const SCRIPT_TOPICS: readonly { topic: RegExp; scripts: readonly string[] }[] = [
  { topic: /\b(?:e2e|ponta a ponta)\b/, scripts: ['test:e2e'] },
  { topic: /\btest\w*\b/, scripts: ['test'] },
  { topic: /\b(?:lint\w*)\b/, scripts: ['lint'] },
  { topic: /\b(?:format\w*|prettier)\b/, scripts: ['format'] },
  { topic: /\b(?:build|compil\w*)\b/, scripts: ['build'] },
  { topic: /\b(?:subir|iniciar|start|dev|desenvolvimento) (?:o )?(?:app|projeto|servidor)?\b/, scripts: ['start:dev', 'dev', 'start'] },
]
const RULE_FILES = ['CLAUDE.md', 'AGENTS.md']
const RULES_DIRECTORY = path.join('.claude', 'rules')
const MIN_KEYWORD_LENGTH = 4
const MAX_KEYWORDS = 6
const MAX_HINTS = 12
const MAX_HINT_LENGTH = 220
const STOPWORDS = new Set([
  'quando',
  'qual',
  'quais',
  'sobre',
  'deve',
  'devo',
  'pode',
  'posso',
  'preciso',
  'fazer',
  'usar',
  'arquivo',
  'projeto',
  'tarefa',
  'existe',
  'esse',
  'essa',
  'isso',
  'onde',
  'como',
])

export type DeterministicAnswerType = { answer: string; evidence: string[] }

export function normalizeQuestion(question: string): string {
  return question
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export function hashQuestion(question: string): string {
  return createHash('sha256').update(normalizeQuestion(question)).digest('hex')
}

export function isOwnerMatter(question: string): boolean {
  return OWNER_MATTER.test(normalizeQuestion(question)) || requiresSpecificApproval(question)
}

// "Qual o comando de teste?" tem resposta exata no package.json: não precisa de modelo.
export function resolveScriptQuestion(question: string, workspacePath: string): DeterministicAnswerType | undefined {
  const normalized = normalizeQuestion(question)
  if (!SCRIPT_INTENT.test(normalized)) return undefined
  const packageText = readTextSafely(path.join(workspacePath, 'package.json'))
  const scripts = parseScripts(packageText)
  if (!packageText || !scripts) return undefined
  const scriptName = SCRIPT_TOPICS.find(({ topic }) => topic.test(normalized))?.scripts.find((candidate) => candidate in scripts)
  if (!scriptName) return undefined
  const line = packageText.split('\n').findIndex((packageLine) => packageLine.includes(`"${scriptName}":`)) + 1
  const command = scriptName === 'test' || scriptName === 'start' ? `npm ${scriptName}` : `npm run ${scriptName}`
  return { answer: `Use \`${command}\` (roda \`${scripts[scriptName]}\`), definido no package.json do projeto.`, evidence: [`package.json:${line}`] }
}

// Pistas, não respostas: linhas das regras do projeto que citam as palavras da pergunta, para o modelo conferir na fonte.
export function findRuleHints(questions: string[], workspacePath: string): string[] {
  const keywords = extractKeywords(questions.join(' '))
  if (!keywords.length) return []
  return listRuleFiles(workspacePath)
    .flatMap((relativePath) => scoreLines(relativePath, readTextSafely(path.join(workspacePath, relativePath)) ?? '', keywords))
    .toSorted((left, right) => right.score - left.score)
    .slice(0, MAX_HINTS)
    .map(({ reference }) => reference)
}

function extractKeywords(text: string): string[] {
  const words = normalizeQuestion(text)
    .split(' ')
    .filter((word) => word.length >= MIN_KEYWORD_LENGTH && !STOPWORDS.has(word))
  return [...new Set(words)].slice(0, MAX_KEYWORDS)
}

function listRuleFiles(workspacePath: string): string[] {
  const rulesDirectory = path.join(workspacePath, RULES_DIRECTORY)
  const rules = existsSync(rulesDirectory)
    ? readdirSync(rulesDirectory)
        .filter((fileName) => fileName.endsWith('.md'))
        .map((fileName) => path.join(RULES_DIRECTORY, fileName))
    : []
  return [...RULE_FILES.filter((fileName) => existsSync(path.join(workspacePath, fileName))), ...rules]
}

function scoreLines(relativePath: string, content: string, keywords: string[]): { score: number; reference: string }[] {
  return content.split('\n').flatMap((line, index) => {
    const normalizedLine = normalizeQuestion(line)
    const score = keywords.filter((keyword) => normalizedLine.includes(keyword)).length
    if (!score) return []
    const text = line.trim().slice(0, MAX_HINT_LENGTH)
    return [{ score, reference: `${relativePath}:${index + 1}: ${text}` }]
  })
}

function parseScripts(packageText: string | undefined): Record<string, string> | undefined {
  if (!packageText) return undefined
  try {
    const parsed: unknown = JSON.parse(packageText)
    const scripts = typeof parsed === 'object' && parsed !== null ? (parsed as { scripts?: unknown }).scripts : undefined
    return typeof scripts === 'object' && scripts !== null ? (scripts as Record<string, string>) : undefined
  } catch {
    return undefined
  }
}

function readTextSafely(filePath: string): string | undefined {
  try {
    return readFileSync(filePath, 'utf8')
  } catch {
    return undefined
  }
}
