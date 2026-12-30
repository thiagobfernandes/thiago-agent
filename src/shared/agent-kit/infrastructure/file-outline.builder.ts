// Mapa por padrão de texto, sem AST: basta para o agente escolher o trecho. O Bulk Reader (Fase 5) troca por análise estática.
const MAX_OUTLINE_ENTRIES = 80
const MAX_SIGNATURE_LENGTH = 140
const SYMBOL_PATTERNS: readonly RegExp[] = [
  /^\s*(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:class|interface|enum|type|namespace)\s+[\w$]+/,
  /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\*?\s+[\w$]+/,
  /^\s*(?:export\s+)?(?:const|let)\s+[\w$]+\s*(?::[^=]+)?=\s*(?:async\s+)?(?:\([^)]*\)|[\w$]+)\s*(?::[^=]+)?=>/,
  /^\s+(?:(?:public|private|protected|static|readonly|async|override|abstract|get|set)\s+)*[\w$]+\s*(?:<[^>]*>)?\s*\([^)]*\)?\s*(?::\s*[^={]+)?\{?\s*$/,
  /^\s*(?:describe|it|test)(?:\.each\([^)]*\))?\(\s*['"`]/,
  /^\s*(?:async\s+)?def\s+\w+|^\s*class\s+\w+/,
  /^\s*(?:pub\s+)?(?:fn|struct|enum|trait|impl)\s+\w+|^\s*func\s+(?:\([^)]*\)\s*)?\w+/,
  /^#{1,4}\s+\S/,
]
const CONTROL_KEYWORDS = /^\s*(?:if|for|while|switch|catch|return|else|do|try|await|new|throw|super|this)\b/

export function buildFileOutline(content: string, filePath: string): string[] {
  const markdown = filePath.toLowerCase().endsWith('.md')
  const outline = content.split('\n').flatMap((line, index) => (isSymbolLine(line, markdown) ? [`${index + 1}: ${formatSignature(line)}`] : []))
  if (outline.length <= MAX_OUTLINE_ENTRIES) return outline
  return [...outline.slice(0, MAX_OUTLINE_ENTRIES), `... mais ${outline.length - MAX_OUTLINE_ENTRIES} símbolos (use Grep)`]
}

function isSymbolLine(line: string, markdown: boolean): boolean {
  if (markdown) return /^#{1,4}\s+\S/.test(line)
  if (CONTROL_KEYWORDS.test(line) || line.trimStart().startsWith('#')) return false
  return SYMBOL_PATTERNS.some((symbolPattern) => symbolPattern.test(line))
}

function formatSignature(line: string): string {
  const signature = line.trim().replace(/\s*\{\s*$/, '')
  return signature.length > MAX_SIGNATURE_LENGTH ? signature.slice(0, MAX_SIGNATURE_LENGTH - 1) + '…' : signature
}
