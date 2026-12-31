import { formatReply } from './format-reply.js'
it('preserves code and separates the language on WhatsApp', () => {
  const code = '\tprintf "**ok**" | grep ok\n\n  echo "$HOME"'
  const md = '# Guia\n```bash\n' + code + '\n```'
  expect(formatReply(md)).toBe('*Guia*\nbash\n```\n' + code + '\n```')
  expect(formatReply('Oi!')).toBe('Oi!')
})
it('preserves literal operators and tabs inside inline and fenced code', () => {
  const line = 'Use `x ** 2 + y ** 2` e `**literal**`'
  expect(formatReply(line)).toBe(line)
  const body = '\tx ** 2 + y ** 2\n\n  a | b'
  expect(formatReply('~~~python\n' + body + '\n~~~')).toBe('python\n```\n' + body + '\n```')
})
