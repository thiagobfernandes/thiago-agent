import { formatReply } from './format-reply.js'
it('preserves code and separates the language on WhatsApp', () => {
  const code = '\tprintf "**ok**" | grep ok\n\n  echo "$HOME"'
  const md = '# Guia\n```bash\n' + code + '\n```'
  expect(formatReply(md)).toBe('*Guia*\nbash\n```\n' + code + '\n```')
  expect(formatReply('Oi!')).toBe('Oi!')
})
