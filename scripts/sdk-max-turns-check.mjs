// Confere, sem gastar tokens, como o Claude Agent SDK instalado aplica o maxTurns: uma API falsa local responde sempre
// com uma chamada de ferramenta, e o script conta quantas chamadas ao modelo o SDK fez até parar.
// Uso: node scripts/sdk-max-turns-check.mjs [maxTurns=3]. Não usa credenciais nem rede externa.
import http from 'node:http'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { query } from '@anthropic-ai/claude-agent-sdk'

const maxTurns = Number(process.argv[2] ?? 3)
let modelCalls = 0

function buildToolUseEvents(model, callNumber) {
  const message = {
    id: `msg_${callNumber}`,
    type: 'message',
    role: 'assistant',
    model,
    content: [],
    stop_reason: null,
    stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 1 },
  }
  return [
    ['message_start', { type: 'message_start', message }],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: `toolu_${callNumber}`, name: 'Glob', input: {} } }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"pattern":"*.md"}' } }],
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ['message_delta', { type: 'message_delta', delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: { output_tokens: 5 } }],
    ['message_stop', { type: 'message_stop' }],
  ]
}

function startFakeApi() {
  const server = http.createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => (body += chunk))
    request.on('end', () => {
      if (!request.url.startsWith('/v1/messages') || request.url.includes('count_tokens')) {
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(JSON.stringify({ input_tokens: 10 }))
        return
      }
      modelCalls++
      const events = buildToolUseEvents(JSON.parse(body || '{}').model, modelCalls)
      response.writeHead(200, { 'content-type': 'text/event-stream' })
      for (const [event, data] of events) response.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
      response.end()
    })
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)))
}

async function main() {
  const sandbox = await mkdtemp(path.join(tmpdir(), 'sdk-max-turns-'))
  const server = await startFakeApi()
  try {
    await writeFile(path.join(sandbox, 'a.md'), 'x')
    const env = {
      PATH: process.env.PATH,
      HOME: sandbox,
      ANTHROPIC_API_KEY: 'sk-ant-offline-check',
      ANTHROPIC_BASE_URL: `http://127.0.0.1:${server.address().port}`,
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      DISABLE_TELEMETRY: '1',
    }
    let result
    try {
      for await (const message of query({
        prompt: 'liste os arquivos',
        options: { maxTurns, tools: ['Glob'], allowedTools: ['Glob'], permissionMode: 'dontAsk', settingSources: [], strictMcpConfig: true, cwd: sandbox, env },
      })) {
        if (message.type === 'result') result = { subtype: message.subtype, numTurns: message.num_turns }
      }
    } catch {
      // O SDK lança depois de entregar o resultado de erro (error_max_turns): o resultado já foi lido acima.
    }
    const report = { maxTurns, modelCalls, ...result, limitRespected: modelCalls === maxTurns }
    process.stdout.write(JSON.stringify(report) + '\n')
    if (!report.limitRespected) process.exitCode = 1
  } finally {
    server.close()
    await rm(sandbox, { recursive: true, force: true })
  }
}

await main()
