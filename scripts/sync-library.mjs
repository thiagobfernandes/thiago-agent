// Baixa as fontes de library/sources.json para library/<coleção>/sources/*.md, que os agentes pesquisam.
// Uso: npm run library:sync [-- <coleção>]
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { gfm } from '@joplin/turndown-plugin-gfm'
import TurndownService from 'turndown'

const LIBRARY_PATH = path.resolve(import.meta.dirname, '../library')
const CONCURRENCY = 4
const TIMEOUT_MS = 60_000
const MIN_CONTENT_LENGTH = 80
const MAX_SLUG_LENGTH = 80
const MAX_TITLE_LENGTH = 140
const ATTACHMENT_PATTERN = /\.(pdf|odt)$/i
const PLONE_DOWNLOAD_SUFFIX = '/@@download/file'

const turndown = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' })
turndown.use(gfm)
turndown.remove(['script', 'style', 'noscript', 'nav', 'iframe', 'button'])
turndown.addRule('images', { filter: ['img', 'svg'], replacement: () => '' })

async function syncCollection(collection, sources) {
  const directory = path.join(LIBRARY_PATH, collection, 'sources')
  await mkdir(directory, { recursive: true })
  const failures = []
  const indexDocuments = await downloadAll(sources, failures)
  const linkedSources = indexDocuments.flatMap((document) => findLinkedSources(document))
  const linkedDocuments = await downloadAll(withoutRepeated(linkedSources, sources), failures)
  const documents = [...indexDocuments.filter((document) => !document.source.indexOnly), ...linkedDocuments]
  for (const document of documents) await writeAtomically(path.join(directory, document.fileName), renderDocument(document))
  // Só limpa quando tudo baixou: numa falha parcial, a cópia antiga vale mais que nenhuma.
  if (failures.length === 0) await removeStaleFiles(directory, documents)
  await writeIndex(directory)
  console.log(`${collection}: ${documents.length} documentos, ${failures.length} falhas`)
  failures.forEach((failure) => console.error(`  FALHOU ${failure}`))
  return failures.length
}

async function downloadAll(sources, failures) {
  const pending = [...sources]
  const documents = []
  const work = async () => {
    for (let source = pending.shift(); source; source = pending.shift()) {
      try {
        documents.push(await downloadWithRetry(source))
      } catch (error) {
        failures.push(`${source.url}: ${error.message}`)
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, work))
  return documents
}

async function downloadWithRetry(source) {
  try {
    return await download(source)
  } catch {
    return download(source)
  }
}

async function download(source) {
  const response = await fetch(buildDownloadUrl(source.url), {
    headers: { 'user-agent': 'Mozilla/5.0 (library-sync)' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const buffer = Buffer.from(await response.arrayBuffer())
  const converted = await convert(buffer, response.headers.get('content-type') ?? '', response.url)
  if (converted.markdown.length < MIN_CONTENT_LENGTH) throw new Error('página sem conteúdo aproveitável')
  const title = chooseTitle(converted.title, source)
  return { source, title, markdown: converted.markdown, fileName: buildFileName(title, source.url) }
}

// Documentos do SEI e anexos não trazem título útil; o texto do link que leva a eles traz.
function chooseTitle(pageTitle, source) {
  if (pageTitle && !pageTitle.startsWith('SEI/')) return pageTitle
  return source.linkText || pageTitle || source.url
}

// No site da UTFPR o endereço do anexo abre uma página; o arquivo em si fica neste sufixo.
function buildDownloadUrl(url) {
  return url.includes('utfpr.edu.br') && ATTACHMENT_PATTERN.test(url) ? url + PLONE_DOWNLOAD_SUFFIX : url
}

async function convert(buffer, contentType, url) {
  if (contentType.includes('pdf')) return { markdown: await convertFile(buffer, (file) => run('pdftotext', ['-layout', file, '-'])) }
  if (contentType.includes('opendocument')) return { markdown: await convertFile(buffer, (file) => readOpenDocument(file)) }
  const text = new TextDecoder(contentType.match(/charset=([\w-]+)/i)?.[1] ?? 'utf-8').decode(buffer)
  if (contentType.includes('html')) return convertHtml(text, url)
  return { title: text.match(/^#\s+(.+)$/m)?.[1], markdown: text.trim() }
}

async function convertFile(buffer, read) {
  const directory = await mkdtemp(path.join(tmpdir(), 'library-'))
  try {
    const file = path.join(directory, 'document')
    await writeFile(file, buffer)
    return read(file).trim()
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

function run(command, commandArguments) {
  return execFileSync(command, commandArguments, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
}

function readOpenDocument(file) {
  const paragraphs = run('unzip', ['-p', file, 'content.xml'])
    .replace(/<text:tab\/>/g, ' ')
    .replace(/<\/text:(p|h)>/g, '\n\n')
  return decodeEntities(paragraphs.replace(/<[^>]+>/g, '')).replace(/\n{3,}/g, '\n\n')
}

function convertHtml(html, url) {
  const content = html.match(/<article[\s\S]*<\/article>/i)?.[0] ?? html.match(/<main[\s\S]*<\/main>/i)?.[0] ?? html.match(/<body[\s\S]*<\/body>/i)?.[0] ?? html
  const title = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) ?? html.match(/<title[^>]*>([\s\S]*?)<\/title>/i))?.[1] ?? ''
  const markdown = turndown
    .turndown(resolveLinks(content, url))
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return {
    title: decodeEntities(title.replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim(),
    markdown,
  }
}

function resolveLinks(html, baseUrl) {
  return html.replace(/href="([^"]+)"/g, (original, href) => {
    const url = decodeEntities(href)
    return URL.canParse(url, baseUrl) ? `href="${new URL(url, baseUrl).href}"` : original
  })
}

function decodeEntities(text) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" }
  return text.replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (_, entity) => entities[entity])
}

function findLinkedSources({ source, markdown }) {
  if (!source.follow) return []
  return [...markdown.matchAll(/\[([^[\]]*)\]\((https?:\/\/[^\s)]+)/g)]
    .map(([, linkText, url]) => ({ url: url.split('#')[0].replace(/\\/g, ''), linkText: cleanLinkText(linkText) }))
    .filter(({ url }) => new RegExp(source.follow, 'i').test(url))
    .filter(({ url, linkText }) => !(source.exclude && new RegExp(source.exclude, 'i').test(`${url} ${linkText}`)))
}

function cleanLinkText(linkText) {
  return linkText
    .replace(/[#*\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TITLE_LENGTH)
}

function withoutRepeated(linkedSources, knownSources) {
  const seenUrls = new Set(knownSources.map((source) => source.url))
  return linkedSources.filter(({ url }) => !seenUrls.has(url) && seenUrls.add(url))
}

function buildFileName(title, url) {
  const slug = title
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/gi, '-')
    .toLowerCase()
    .slice(0, MAX_SLUG_LENGTH)
  const urlHash = createHash('sha256').update(url).digest('hex').slice(0, 6)
  return `${slug.replace(/^-|-$/g, '')}-${urlHash}.md`
}

function renderDocument({ source, title, markdown }) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
  return `---\ntitle: ${JSON.stringify(title)}\nsource: ${source.url}\nfetchedAt: ${today}\n---\n\n${markdown}\n`
}

async function writeAtomically(filePath, content) {
  await writeFile(`${filePath}.tmp`, content)
  await rename(`${filePath}.tmp`, filePath)
}

async function removeStaleFiles(directory, documents) {
  const currentFiles = new Set(documents.map((document) => document.fileName))
  for (const fileName of await readdir(directory)) {
    if (!currentFiles.has(fileName)) await rm(path.join(directory, fileName))
  }
}

async function writeIndex(directory) {
  const fileNames = (await readdir(directory)).filter((fileName) => fileName.endsWith('.md') && fileName !== 'INDEX.md').sort()
  const lines = await Promise.all(fileNames.map((fileName) => buildIndexLine(directory, fileName)))
  await writeAtomically(path.join(directory, 'INDEX.md'), `# Índice das fontes baixadas\n\n${lines.join('\n')}\n`)
}

async function buildIndexLine(directory, fileName) {
  const content = await readFile(path.join(directory, fileName), 'utf8')
  const field = (name) => content.match(new RegExp(`^${name}: (.+)$`, 'm'))?.[1]
  return `- ${fileName} | ${JSON.parse(field('title'))} | ${field('source')} | baixado em ${field('fetchedAt')}`
}

const collections = JSON.parse(await readFile(path.join(LIBRARY_PATH, 'sources.json'), 'utf8'))
const requestedCollection = process.argv[2]
if (requestedCollection && !collections[requestedCollection]) throw new Error(`Coleção inexistente: ${requestedCollection}`)
const selected = Object.entries(collections).filter(([collection]) => !requestedCollection || collection === requestedCollection)
const failureCounts = await Promise.all(selected.map(([collection, sources]) => syncCollection(collection, sources)))
if (failureCounts.some((failureCount) => failureCount > 0)) process.exitCode = 1
