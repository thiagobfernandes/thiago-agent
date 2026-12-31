const CODE_SPAN = /(?<!`)(`+)(?!`)((?:(?!\n[ \t]*\n)[\s\S])*?[^`])\1(?!`)/g

// Adaptar apenas na saída. O texto registrado, mensagens encaminhadas e comandos permanecem intactos.
export function formatReply(text: string) {
  const output: string[] = []
  let prose: string[] = []
  let marker = ''
  const flush = () => {
    if (prose.length) output.push(formatProse(prose.join('\n')))
    prose = []
  }
  for (const line of text.split('\n')) {
    if (marker) {
      const closes = line.trim() === marker
      if (closes) marker = ''
      output.push(closes ? '```' : line)
      continue
    }
    const open = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    // Crase depois da abertura é código em linha, não um bloco.
    if (!open || (open[1].startsWith('`') && open[2].includes('`'))) {
      prose.push(line)
      continue
    }
    flush()
    marker = open[1]
    const label = open[2].trim()
    output.push((label ? label + '\n' : '') + '```')
  }
  flush()
  return output.join('\n')
}

// O código em linha sai do texto durante a troca de negrito e volta idêntico. Crase sem par é texto comum.
function formatProse(text: string) {
  const spans: string[] = []
  return text
    .replace(CODE_SPAN, (span) => `\uE000${spans.push(span) - 1}\uE001`)
    .replace(/^#{1,6} +(.+)$/gm, '*$1*')
    .replace(/\*\*([^*]+)\*\*/g, '*$1*')
    .replace(/\uE000(\d+)\uE001/g, (match, index: string) => spans[Number(index)] ?? match)
}
