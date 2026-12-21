// Confere a biblioteca de skills dos agentes contra capabilities/skills.lock.json (origem, versão e conteúdo).
// Uso: node scripts/check-skills.mjs            confere
//      node scripts/check-skills.mjs --update   regrava os hashes, depois de revisar a mudança
import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const LIBRARY_PATH = path.resolve(import.meta.dirname, '../capabilities')
const SKILLS_PATH = path.join(LIBRARY_PATH, 'skills')
const LOCK_PATH = path.join(LIBRARY_PATH, 'skills.lock.json')
// hooks/, agents/, commands/ ou .mcp.json seriam carregados pelo plugin e dariam a uma skill mais poder que texto.
const ALLOWED_LIBRARY_ENTRIES = ['.claude-plugin', 'README.md', 'licenses', 'skills', 'skills.lock.json']
const ALLOWED_PLUGIN_ENTRIES = ['plugin.json']
const ALLOWED_PLUGIN_KEYS = ['name', 'version', 'description']
// allowed-tools, hooks, context, agent e model mudariam permissões ou execução do agente.
const ALLOWED_FRONTMATTER_KEYS = ['name', 'description', 'when_to_use', 'license', 'metadata']
const REQUIRED_LOCK_FIELDS = ['origin', 'version', 'license', 'mode']
const SUSPICIOUS_PATTERNS = [
  { pattern: /!`[^`]+`|^```!/m, reason: 'comando executado ao abrir a skill' },
  { pattern: /ignore (?:all |any )?(?:previous|prior|above) instructions/i, reason: 'tentativa de trocar as instruções' },
  { pattern: /do not (?:tell|inform|mention (?:this )?to) the user/i, reason: 'pede para esconder algo de quem usa' },
  { pattern: /[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/, reason: 'caractere invisível' },
]

export async function checkSkillLibrary(update = false) {
  const lock = JSON.parse(await readFile(LOCK_PATH, 'utf8'))
  const skillNames = (await readdir(SKILLS_PATH)).sort()
  const problems = [...(await findLibraryProblems()), ...findLockProblems(lock, skillNames)]
  for (const skillName of skillNames) {
    const skillFiles = await readSkillFiles(skillName)
    problems.push(...findContentProblems(skillName, skillFiles))
    const contentHash = hashFiles(skillFiles)
    if (update && lock[skillName]) lock[skillName].sha256 = contentHash
    if (lock[skillName] && lock[skillName].sha256 !== contentHash) problems.push(`${skillName}: conteúdo diferente do registrado no lock`)
  }
  if (problems.length > 0) {
    throw new Error(problems.join('\n'))
  }
  if (update) await writeFile(LOCK_PATH, `${JSON.stringify(lock, null, 2)}\n`)
  return skillNames.length
}

async function findLibraryProblems() {
  const libraryEntries = await readdir(LIBRARY_PATH)
  const pluginEntries = await readdir(path.join(LIBRARY_PATH, '.claude-plugin'))
  const pluginManifest = JSON.parse(await readFile(path.join(LIBRARY_PATH, '.claude-plugin/plugin.json'), 'utf8'))
  return [
    ...findUnexpected(libraryEntries, ALLOWED_LIBRARY_ENTRIES),
    ...findUnexpected(pluginEntries, ALLOWED_PLUGIN_ENTRIES),
    ...findUnexpected(Object.keys(pluginManifest), ALLOWED_PLUGIN_KEYS),
  ].map((unexpectedEntry) => `capabilities: '${unexpectedEntry}' não é permitido`)
}

function findUnexpected(entries, allowedEntries) {
  return entries.filter((entry) => !allowedEntries.includes(entry))
}

function findLockProblems(lock, skillNames) {
  const unregistered = skillNames.filter((skillName) => !lock[skillName]).map((skillName) => `${skillName}: sem registro no lock`)
  const missing = Object.keys(lock)
    .filter((skillName) => !skillNames.includes(skillName))
    .map((skillName) => `${skillName}: está no lock, mas não existe`)
  const incomplete = Object.entries(lock).flatMap(([skillName, lockEntry]) =>
    REQUIRED_LOCK_FIELDS.filter((lockField) => !lockEntry[lockField]).map((lockField) => `${skillName}: falta '${lockField}' no lock`),
  )
  return [...unregistered, ...missing, ...incomplete]
}

async function readSkillFiles(skillName) {
  const directoryEntries = await readdir(path.join(SKILLS_PATH, skillName), { recursive: true, withFileTypes: true })
  const filePaths = directoryEntries
    .filter((directoryEntry) => !directoryEntry.isDirectory())
    .map((directoryEntry) => path.join(directoryEntry.parentPath, directoryEntry.name))
    .sort()
  return Promise.all(filePaths.map(async (filePath) => ({ name: path.relative(SKILLS_PATH, filePath), content: await readFile(filePath, 'utf8') })))
}

function findContentProblems(skillName, skillFiles) {
  const skillFile = skillFiles.find(({ name }) => name === path.join(skillName, 'SKILL.md'))
  if (!skillFile) return [`${skillName}: sem SKILL.md`]
  const suspicious = skillFiles.flatMap(({ name, content }) =>
    SUSPICIOUS_PATTERNS.filter(({ pattern }) => pattern.test(content)).map(({ reason }) => `${name}: ${reason}`),
  )
  return [...findFrontmatterProblems(skillName, skillFile.content), ...suspicious]
}

function findFrontmatterProblems(skillName, content) {
  const frontmatter = content.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1]
  if (!frontmatter) return [`${skillName}: sem frontmatter`]
  const keys = [...frontmatter.matchAll(/^([\w-]+):/gm)].map(([, key]) => key)
  const declaredName = frontmatter.match(/^name:\s*["']?([\w-]+)/m)?.[1]
  const nameProblems = declaredName === skillName ? [] : [`${skillName}: 'name' diferente da pasta`]
  return [...nameProblems, ...findUnexpected(keys, ALLOWED_FRONTMATTER_KEYS).map((key) => `${skillName}: campo '${key}' não permitido no frontmatter`)]
}

function hashFiles(skillFiles) {
  const hash = createHash('sha256')
  for (const { name, content } of skillFiles) hash.update(`${name}\0${content}\0`)
  return hash.digest('hex')
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  try {
    const count = await checkSkillLibrary(process.argv.includes('--update'))
    console.log(`${count} skills conferidas`)
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
