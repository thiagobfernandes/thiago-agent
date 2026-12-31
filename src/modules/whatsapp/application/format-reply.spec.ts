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
it('formats bold around inline code and survives an unmatched backtick', () => {
  expect(formatReply('**Guia** rode `a ** 2 + b ** 2` **agora**')).toBe('*Guia* rode `a ** 2 + b ** 2` *agora*')
  expect(formatReply('**Rode `x ** 2`**')).toBe('*Rode `x ** 2`*')
  expect(formatReply('Falta ` aqui\n**Negrito**\n```bash\nls\n```\n**Fim**')).toBe('Falta ` aqui\n*Negrito*\nbash\n```\nls\n```\n*Fim*')
  expect(formatReply('``a ` ** b`` e `**x\ny**`')).toBe('``a ` ** b`` e `**x\ny**`')
})
