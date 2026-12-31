// Adaptar apenas na saída. O texto registrado, mensagens encaminhadas e comandos permanecem intactos.
export function formatReply(text: string) {
  let marker = ''
  let inline = ''
  return text
    .split('\n')
    .map((line) => {
      if (marker) {
        if (line.trim() === marker) {
          marker = ''
          return '```'
        }
        return line
      }
      if (inline || (/`/.test(line) && !/^ {0,3}[`~]{3,}/.test(line))) {
        for (const [ticks] of line.matchAll(/`+/g)) {
          if (!inline) inline = ticks
          else if (inline === ticks) inline = ''
        }
        return line
      }
      const open = /^ {0,3}(`{3,}|~{3,})([\w+#.-]*)(.*)$/.exec(line)
      if (open) {
        marker = open[1]
        const label = (open[2] + open[3]).trim()
        return (label ? label + '\n' : '') + '```'
      }
      return line.replace(/^#{1,6} +(.+)$/, '*$1*').replace(/\*\*([^*]+)\*\*/g, '*$1*')
    })
    .join('\n')
}
