import { activity } from './activity.js'
it('projects only permitted fields and correlates phases', () => {
  const start = activity({ tool: 'Edit', phase: 'requested', id: 'secret', input: { path: 'src/main.ts', before: 'return false', after: 'return true' } })
  expect(start.details.diff).toBe('-return false\n+return true')
  const end = activity({ tool: 'Edit', phase: 'success', id: 'secret', input: { path: '.env', before: 'return false', after: 'return true' } })
  expect(end.call).toEqual(start.call)
  expect(end.details.diff).toBeUndefined()
  expect(JSON.stringify(end)).not.toContain('secret')
})
it('omits arbitrary output, secrets and unknown commands', () => {
  const event = { tool: 'RunCommand', id: '1', phase: 'failed' as const, output: 'token=secret\nTests 3 passed\nsecret', exitCode: 1 }
  expect(activity({ ...event, input: { command: 'npm test' } }).details.result).toBe('Tests 3 passed')
  expect(JSON.stringify(activity({ ...event, input: { command: 'npm test; echo secret' } }))).not.toContain('secret')
})
it('limits source paths and read ranges to confirmed, relative source files', () => {
  const read = { id: 'r', tool: 'Read', range: { start: 5, count: 7 }, phase: 'success' as const }
  for (const path of ['.env', '../src/main.ts', 'src/token.ts', '/personal/src/index.ts', 'src/secret.key']) {
    expect(activity({ ...read, input: { path } }).details.path).toBeUndefined()
  }
  expect(activity({ ...read, input: { path: 'src/main.ts' } }).details).toMatchObject({ firstLine: 5, lines: 7 })
})
