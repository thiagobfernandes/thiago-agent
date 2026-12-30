// Corta na última palavra inteira. O chamador diz onde está o texto completo.
export function shortenText(text: string, limit: number): string {
  const singleLine = text.replace(/\s+/g, ' ').trim()
  if (singleLine.length <= limit) return singleLine
  const clipped = singleLine.slice(0, limit - 1)
  const lastSpace = clipped.lastIndexOf(' ')
  return (lastSpace > limit / 2 ? clipped.slice(0, lastSpace) : clipped).trimEnd() + '…'
}
