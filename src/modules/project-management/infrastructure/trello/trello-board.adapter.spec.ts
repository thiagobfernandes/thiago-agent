import { TrelloBoardAdapter } from './trello-board.adapter.js'
import { TrelloEnvironmentSchema } from './trello-environment.schema.js'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('requires non-empty credentials only while enabled', () => {
  expect(TrelloEnvironmentSchema.validate({ TRELLO_ENABLED: false }).error).toBeUndefined()
  expect(TrelloEnvironmentSchema.validate({ TRELLO_ENABLED: true, TRELLO_KEY: '', TRELLO_TOKEN: '' }).error).toBeDefined()
})

it('serializes HTTP requests, keeps OAuth out of query parameters and encodes moves', async () => {
  const calls: Request[] = []
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    const request = new Request(url, init)
    calls.push(request)
    if (calls.length === 1) return new Response('{}', { status: 429, headers: { 'retry-after': '0' } })
    return Response.json(
      request.method === 'GET' ? [{ id: 'b', name: 'Example', closed: false }] : { id: 'c', idList: 'a', name: 'Task', idLabels: [], closed: false },
    )
  })
  vi.stubEnv('TRELLO_ENABLED', 'true')
    .stubEnv('TRELLO_KEY', 'example-key')
    .stubEnv('TRELLO_TOKEN', 'example-token')
    .stubEnv('TRELLO_BASE_URL', 'https://example.org/1')
  const adapter = new TrelloBoardAdapter()
  expect(await adapter.listMemberBoards()).toHaveLength(1)
  await adapter.createCard({ listId: 'a', name: 'Task', description: 'A & B', labelIds: [] })
  await adapter.updateCard('c', { listId: 'b' })
  expect(calls.map((c) => c.method)).toEqual(['GET', 'GET', 'POST', 'PUT'])
  expect(new URL(calls[0].url).pathname + '?').toMatch(/^\/1\/members\/me\/boards\?/)
  expect(calls.every((c) => !c.url.includes('example-token') && c.headers.get('authorization')?.includes('oauth_token="example-token"'))).toBe(true)
  expect(new URLSearchParams(await calls[2].text()).get('desc')).toBe('A & B')
  expect(await calls[3].text()).toBe('idList=b')
})

it.each([401, 403, 500, 503])('does not retry ambiguous POSTs or reveal upstream bodies on %i', async (status) => {
  vi.stubEnv('TRELLO_ENABLED', 'true').stubEnv('TRELLO_KEY', 'test').stubEnv('TRELLO_TOKEN', 'test')
  const send = vi.fn(async () => new Response('private', { status }))
  vi.stubGlobal('fetch', send)
  await expect(new TrelloBoardAdapter().createBoard('x', 'board')).rejects.not.toThrow('private')
  expect(send).toHaveBeenCalledTimes(1)
})

it('creates lists and checklists on the requested board and card', async () => {
  vi.stubEnv('TRELLO_ENABLED', 'true').stubEnv('TRELLO_KEY', 'test').stubEnv('TRELLO_TOKEN', 'test')
  const calls: Request[] = []
  vi.stubGlobal('fetch', async (url: URL, init: RequestInit) => {
    calls.push(new Request(url, init))
    return Response.json({ id: 'new', name: 'Itens', closed: false })
  })
  const board = new TrelloBoardAdapter()
  await board.createList('board', 'Itens', 1)
  await board.createChecklist('card', 'Itens')
  expect(calls.map((r) => [r.method, new URL(r.url).pathname])).toEqual([
    ['POST', '/1/lists'],
    ['POST', '/1/checklists'],
  ])
  expect(new URLSearchParams(await calls[0].text()).get('idBoard')).toBe('board')
  expect(new URLSearchParams(await calls[1].text()).get('idCard')).toBe('card')
})

it('rejects successful responses with missing structure IDs without leaking the response', async () => {
  vi.stubEnv('TRELLO_ENABLED', 'true').stubEnv('TRELLO_KEY', 'test').stubEnv('TRELLO_TOKEN', 'test')
  const send = vi.fn(async () => Response.json({ name: 'private', closed: false }))
  vi.stubGlobal('fetch', send)
  await expect(new TrelloBoardAdapter().createBoard('w', 'B')).rejects.toThrow(/^Resposta inválida do Trello$/)
  expect(send).toHaveBeenCalledTimes(1)
})
