import { shortenText } from './text.shortener.js'

it('keeps short text and cuts long text at a word', () => {
  expect(shortenText('  um\n dois ', 20)).toBe('um dois')
  expect(shortenText('palavra comprida aqui', 18)).toBe('palavra comprida…')
  expect(shortenText('x'.repeat(50), 10)).toHaveLength(10)
})
