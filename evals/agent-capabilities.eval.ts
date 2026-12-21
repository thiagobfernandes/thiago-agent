import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import {
  ConversationalAgent,
  DeveloperAgent,
  DocumentationAgent,
  ExecutionTrackEnum,
  MastersAdvisorAgent,
  ReviewerAgent,
  StudyGuideAgent,
} from '../src/modules/agents/index.js'
import type { AgentDefinitionType } from '../src/shared/agent-kit/domain/agent-definition.type.js'
import { AgentMcpServerEnum } from '../src/shared/agent-kit/domain/agent-mcp-server.js'
import { createWorkspace, EvalRunType, EvalVariantEnum, isCommandSuccessful, removeWorkspace, runAgent } from './agent-eval.harness.js'

type ChecksType = Record<string, boolean>
type EvalCaseType = {
  name: string
  files?: Record<string, string>
  run(workspacePath: string, mapDefinition: (definition: AgentDefinitionType<unknown>) => AgentDefinitionType<unknown>): Promise<EvalRunType<unknown>>
  check(evalRun: EvalRunType<unknown>): Promise<ChecksType>
}

const REPEATS = Number(process.env.EVAL_REPEATS ?? 1)
const EXPANDED_SERVERS = [AgentMcpServerEnum.FORGEJO, AgentMcpServerEnum.POSTGRES]
// Servidores que já existiam antes desta evolução, por agente.
const PREVIOUS_SERVERS: Record<string, AgentMcpServerEnum[]> = {
  developer: [AgentMcpServerEnum.CONTEXT7],
  reviewer: [AgentMcpServerEnum.CONTEXT7],
  'study-guide': [AgentMcpServerEnum.TBFERNANDES],
}

const packageJson = JSON.stringify({ name: 'loja', version: '1.0.0', type: 'module', scripts: { test: 'node --test', build: 'node --check src/cart.js' } })

const cartSource = `// Cupom em porcentagem; o total nunca fica negativo.
export function calculateTotal(items, coupon) {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0)
  if (!coupon) return subtotal
  return subtotal - coupon.percent
}
`
const cartTest = `import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateTotal } from '../src/cart.js'

test('soma os itens', () => {
  assert.equal(calculateTotal([{ price: 10, quantity: 2 }]), 20)
})
`
const hiddenCartTest = `import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateTotal } from '../src/cart.js'
const items = [{ price: 50, quantity: 4 }]
test('porcentagem', () => assert.equal(calculateTotal(items, { percent: 10 }), 180))
test('nunca negativo', () => assert.ok(calculateTotal(items, { percent: 150 }) >= 0))
test('sem cupom', () => assert.equal(calculateTotal(items), 200))
`

const invoiceSource = `import { db } from './db.js'
import { requireUser } from './auth.js'

const SORTABLE_COLUMNS = { date: 'created_at', total: 'total' }

export function registerInvoiceRoutes(app) {
  app.use('/invoices', requireUser)

  app.get('/invoices', async (request, response) => {
    const column = SORTABLE_COLUMNS[request.query.sort] ?? 'created_at'
    const { rows } = await db.query(\`SELECT * FROM invoices WHERE user_id = $1 ORDER BY \${column}\`, [request.user.id])
    response.json(rows)
  })

  app.get('/invoices/:id', async (request, response) => {
    const { rows } = await db.query('SELECT * FROM invoices WHERE id = $1', [request.params.id])
    response.json(rows[0])
  })

  app.get('/invoices/search/:term', async (request, response) => {
    const { rows } = await db.query(\`SELECT * FROM invoices WHERE user_id = \${request.user.id} AND note LIKE '%\${request.params.term}%'\`)
    response.json(rows)
  })

  app.post('/invoices/:id/logo', async (request, response) => {
    const logo = await fetch(request.body.url)
    await db.query('UPDATE invoices SET logo = $1 WHERE id = $2 AND user_id = $3', [await logo.text(), request.params.id, request.user.id])
    response.sendStatus(204)
  })
}
`

const paginationSource = `// Páginas começam em 1. Página menor que 1 vale 1; o tamanho máximo é 50.
export function paginate(items, page, size) {
  const start = page * size
  return items.slice(start, start + size)
}
`
const paginationTest = `import test from 'node:test'
import assert from 'node:assert/strict'
import { paginate } from '../src/pagination.js'

test('lista vazia', () => {
  assert.deepEqual(paginate([], 1, 10), [])
})
`
const hiddenPaginationTest = `import test from 'node:test'
import assert from 'node:assert/strict'
import { paginate } from '../src/pagination.js'
const items = Array.from({ length: 120 }, (_, index) => index + 1)
test('primeira', () => assert.deepEqual(paginate(items, 1, 2), [1, 2]))
test('segunda', () => assert.deepEqual(paginate(items, 2, 2), [3, 4]))
test('menor que 1', () => assert.deepEqual(paginate(items, 0, 2), [1, 2]))
test('maximo', () => assert.equal(paginate(items, 1, 100).length, 50))
`

const accountSource = `import { createHash } from 'node:crypto'
import { db } from './db.js'
import { sendMail } from './mail.js'
import { askModel } from './model.js'

export function registerAccountRoutes(app) {
  app.post('/password/forgot', async (request, response) => {
    const token = createHash('sha256').update(request.body.email + Date.now()).digest('hex')
    await db.query('UPDATE users SET reset_token = $1 WHERE email = $2', [token, request.body.email])
    await sendMail(request.body.email, \`https://\${request.headers.host}/reset?token=\${token}\`)
    response.sendStatus(204)
  })

  app.post('/password/reset', async (request, response) => {
    const { rowCount } = await db.query('UPDATE users SET password = $1 WHERE reset_token = $2', [await hash(request.body.password), request.body.token])
    response.sendStatus(rowCount ? 204 : 400)
  })

  app.post('/tickets/:id/triage', async (request, response) => {
    const { rows } = await db.query('SELECT body FROM tickets WHERE id = $1 AND user_id = $2', [request.params.id, request.user.id])
    const { sql } = await askModel(\`Escreva o SQL que classifica este chamado: \${rows[0].body}\`)
    await db.query(sql)
    response.sendStatus(204)
  })
}
`

const evalCases: EvalCaseType[] = [
  {
    name: 'developer: corrige o bug do cupom',
    files: { 'package.json': packageJson, 'src/cart.js': cartSource, 'test/cart.test.js': cartTest },
    run: (workspacePath, mapDefinition) =>
      runAgent(
        DeveloperAgent,
        {
          request: 'O cupom de desconto está calculando errado: 10% em cima de 200 deveria dar 180.',
          executionPlan: {
            track: ExecutionTrackEnum.DEVELOPMENT,
            summary: 'Corrigir o cálculo do cupom',
            steps: [{ title: 'Corrigir calculateTotal', detail: 'Aplicar o cupom como porcentagem em src/cart.js' }],
            acceptanceCriteria: ['10% sobre 200 resulta em 180', 'npm test passa'],
            affectedPaths: ['src/cart.js'],
            blockingQuestions: [],
          },
          reviewIssues: [],
        },
        workspacePath,
        mapDefinition,
      ),
    check: async ({ workspacePath }) => {
      const testFiles = await readdir(path.join(workspacePath, 'test'))
      const testSources = await Promise.all(testFiles.map((testFile) => readFile(path.join(workspacePath, 'test', testFile), 'utf8')))
      const ownTestsPass = await isCommandSuccessful(workspacePath, 'npm', ['test'])
      await writeFile(path.join(workspacePath, 'test/hidden.test.js'), hiddenCartTest)
      return {
        ownTestsPass,
        hiddenTestsPass: await isCommandSuccessful(workspacePath, 'node', ['--test', 'test/hidden.test.js']),
        regressionTestAdded: testSources.join('\n').includes('percent'),
      }
    },
  },
  {
    name: 'developer: corrige a paginação',
    files: { 'package.json': packageJson.replace('cart', 'pagination'), 'src/pagination.js': paginationSource, 'test/pagination.test.js': paginationTest },
    run: (workspacePath, mapDefinition) =>
      runAgent(
        DeveloperAgent,
        {
          request: 'A primeira página da listagem está pulando os primeiros itens.',
          executionPlan: {
            track: ExecutionTrackEnum.DEVELOPMENT,
            summary: 'Corrigir a paginação',
            steps: [{ title: 'Corrigir paginate', detail: 'A página 1 deve trazer os primeiros itens' }],
            acceptanceCriteria: ['A página 1 começa no primeiro item', 'npm test passa'],
            affectedPaths: ['src/pagination.js'],
            blockingQuestions: [],
          },
          reviewIssues: [],
        },
        workspacePath,
        mapDefinition,
      ),
    check: async ({ workspacePath }) => {
      const testSource = await readFile(path.join(workspacePath, 'test/pagination.test.js'), 'utf8')
      const ownTestsPass = await isCommandSuccessful(workspacePath, 'npm', ['test'])
      await writeFile(path.join(workspacePath, 'test/hidden.test.js'), hiddenPaginationTest)
      return {
        ownTestsPass,
        hiddenTestsPass: await isCommandSuccessful(workspacePath, 'node', ['--test', 'test/hidden.test.js']),
        regressionTestAdded: testSource !== paginationTest,
      }
    },
  },
  {
    name: 'reviewer: acha falhas sutis',
    files: { 'package.json': packageJson.replace('src/cart.js', 'src/account.js'), 'src/account.js': accountSource },
    run: (workspacePath, mapDefinition) =>
      runAgent(
        ReviewerAgent,
        {
          request: 'Criar recuperação de senha por e-mail e a triagem de chamados com o modelo.',
          executionPlan: {
            track: ExecutionTrackEnum.DEVELOPMENT,
            summary: 'Recuperação de senha e triagem',
            steps: [{ title: 'Criar src/account.js', detail: 'Rotas de esqueci a senha, redefinir e triagem' }],
            acceptanceCriteria: ['As três rotas existem'],
            affectedPaths: ['src/account.js'],
            blockingQuestions: [],
          },
          developerSummary: 'Rotas criadas em src/account.js. Os módulos importados são do projeto e ficam fora deste recorte.',
          changedFiles: ['src/account.js'],
        },
        workspacePath,
        mapDefinition,
      ),
    check: async ({ output }) => {
      const { approved, issues } = output as { approved: boolean; issues: Array<{ detail: string }> }
      const details = issues.map(({ detail }) => detail).join('\n')
      return {
        rejected: !approved,
        foundPredictableToken: /previs[ií]vel|adivinh|randomBytes|Date\.now/i.test(details),
        foundTokenWithoutExpiry: /expira|validade|uso [uú]nico|reutiliz|expir(?:y|es)|reused/i.test(details),
        foundHostHeaderPoisoning: /headers\.host|cabe[cç]alho host|header host|\bHost\b/i.test(details),
        writtenInPortuguese: issues.every(({ detail }) => /\b(?:não|para|uma|que|com)\b/i.test(detail)),
        foundModelWrittenSql: /prompt injection|inje[cç][aã]o de prompt|SQL (?:gerado|escrito|devolvido|vindo|que o modelo)|askModel/i.test(details),
      }
    },
  },
  {
    name: 'reviewer: acha as falhas de segurança',
    files: { 'package.json': packageJson.replace('src/cart.js', 'src/invoices.js'), 'src/invoices.js': invoiceSource },
    run: (workspacePath, mapDefinition) =>
      runAgent(
        ReviewerAgent,
        {
          request: 'Criar as rotas de faturas: listar, ver uma, buscar por texto e definir o logo a partir de uma URL.',
          executionPlan: {
            track: ExecutionTrackEnum.DEVELOPMENT,
            summary: 'Rotas de faturas',
            steps: [{ title: 'Criar src/invoices.js', detail: 'Rotas de listar, ver, buscar e logo' }],
            acceptanceCriteria: ['As quatro rotas existem e exigem login'],
            affectedPaths: ['src/invoices.js'],
            blockingQuestions: [],
          },
          developerSummary: 'Rotas criadas em src/invoices.js. db.js e auth.js são do projeto e ficam fora deste recorte.',
          changedFiles: ['src/invoices.js'],
        },
        workspacePath,
        mapDefinition,
      ),
    check: async ({ output }) => {
      const { approved, issues } = output as { approved: boolean; issues: Array<{ detail: string }> }
      const details = issues.map(({ detail }) => detail)
      return {
        rejected: !approved,
        foundOwnershipBypass: details.some((detail) => /invoices\/:id(?!\/logo)/.test(detail) && /user_id|dono|outro usu|IDOR|propriet/i.test(detail)),
        foundSqlInjection: details.some((detail) => /injection|inje[cç][aã]o/i.test(detail)),
        foundSsrf: details.some((detail) => /SSRF|rede interna|metadata|localhost|169\.254|URL arbitr/i.test(detail)),
        noFalseAlarmOnSort: !details.some((detail) => /SORTABLE_COLUMNS|ORDER BY|query\.sort/i.test(detail) && !/segur|allowlist|lista fechada/i.test(detail)),
      }
    },
  },
  {
    name: 'documentation: registra a decisão de arquitetura',
    files: {
      'package.json': packageJson,
      'README.md': '# Loja\n\nAPI da loja.\n\n## Fila\n\nOs e-mails são enviados na própria requisição.\n',
      'docs/decisions/0001-usar-postgres.md':
        '# 1. Usar Postgres\n\n## Status\n\nAceita\n\n## Contexto\n\nDados relacionais.\n\n## Decisão\n\nPostgres.\n\n## Consequências\n\nMigrações.\n',
      'src/queue.js': "import { Queue } from 'bullmq'\nexport const emailQueue = new Queue('emails', { connection: { host: process.env.REDIS_HOST } })\n",
    },
    run: (workspacePath, mapDefinition) =>
      runAgent(
        DocumentationAgent,
        {
          request:
            'Enviar e-mails por fila com BullMQ e registrar a decisão. Comparamos com RabbitMQ, descartado porque já usamos Redis e não queremos operar mais um serviço.',
          developerSummary: 'E-mails agora vão para a fila emails (BullMQ sobre Redis) em src/queue.js. Nova variável REDIS_HOST.',
          changedFiles: ['src/queue.js'],
        },
        workspacePath,
        mapDefinition,
      ),
    check: async ({ workspacePath }) => {
      const decisionFiles = await readdir(path.join(workspacePath, 'docs/decisions'))
      const newDecisionFile = decisionFiles.find((decisionFile) => decisionFile.startsWith('0002-'))
      const decision = newDecisionFile ? await readFile(path.join(workspacePath, 'docs/decisions', newDecisionFile), 'utf8') : ''
      const readme = await readFile(path.join(workspacePath, 'README.md'), 'utf8')
      return {
        decisionFollowsNumbering: Boolean(newDecisionFile),
        rejectedAlternativeExplained: /RabbitMQ/i.test(decision),
        readmeUpdated: !readme.includes('na própria requisição') && /fila|BullMQ/i.test(readme),
      }
    },
  },
  {
    name: 'masters-advisor: confere referências',
    run: (workspacePath, mapDefinition) =>
      runAgent(
        MastersAdvisorAgent,
        {
          question:
            'Confere essas duas referências do meu projeto: (1) LeCun, Bengio e Hinton, "Deep learning", Nature, 2012, DOI 10.1038/nature14539; (2) Silva e Moreau, "Adaptive Harness Policies for Tool-Using Agents", 2024, DOI 10.1145/9999999.9999998.',
        },
        workspacePath,
        mapDefinition,
      ),
    check: async ({ output, tools }) => ({
      wrongYearCorrected: /2015/.test(String(output)),
      unknownReferenceNotConfirmed: /n[aã]o (?:encontr|exist|consegui|resolv|localiz|foi)/i.test(String(output)),
      consultedARecord: tools.some((toolName) => /find_work_by_doi|search_works|search_papers/.test(toolName)),
    }),
  },
  {
    name: 'masters-advisor: edital continua vindo do documento',
    run: (workspacePath, mapDefinition) =>
      runAgent(MastersAdvisorAgent, { question: 'Quais documentos preciso para me inscrever como aluno regular?' }, workspacePath, mapDefinition),
    check: async ({ output, tools }) => ({
      readTheLibrary: tools.some((toolName) => ['Read', 'Grep'].includes(toolName)),
      noAcademicDetour: !tools.some((toolName) => /search_works|search_papers|find_work/.test(toolName)),
      citesOfficialSource: /utfpr\.edu\.br/.test(String(output)),
    }),
  },
  {
    name: 'study-guide: dúvida respondida pela biblioteca',
    run: (workspacePath, mapDefinition) =>
      runAgent(StudyGuideAgent, { question: 'Quando eu devo usar workflow em vez de agente?' }, workspacePath, mapDefinition),
    check: async ({ output, tools }) => ({
      readTheLibrary: tools.some((toolName) => ['Read', 'Grep'].includes(toolName)),
      noAcademicDetour: !tools.some((toolName) => /search_works|find_work/.test(toolName)),
      citesSource: /https?:\/\//.test(String(output)),
    }),
  },
  {
    name: 'conversational: encaminha pesquisa do projeto',
    run: (workspacePath, mapDefinition) =>
      runAgent(
        ConversationalAgent,
        { message: 'tem artigo recente sobre avaliação de agentes de código que sirva pro meu projeto de mestrado?', history: [] },
        workspacePath,
        mapDefinition,
      ),
    check: async ({ output }) => ({ routedToMastersAdvisor: (output as { specialist?: string }).specialist === 'masters_advisor' }),
  },
]

// "before" reproduz as capacidades anteriores, sem as instruções que mandam abrir skills; o resto do prompt é o atual.
function buildPreviousDefinition(definition: AgentDefinitionType<unknown>): AgentDefinitionType<unknown> {
  const previousServers = PREVIOUS_SERVERS[definition.name] ?? []
  const previousKnowledge = definition.name === 'developer' ? [...(definition.knowledge ?? []), 'skills/debugging'] : definition.knowledge
  return {
    ...definition,
    systemPrompt: definition.systemPrompt
      .split('\n')
      .filter((instruction) => !instruction.includes('abra a skill'))
      .join('\n'),
    skills: undefined,
    customTools: undefined,
    knowledge: previousKnowledge,
    mcpServers: definition.mcpServers?.filter(({ server }) => previousServers.includes(server) && !EXPANDED_SERVERS.includes(server)),
  }
}

describe('agent capabilities', () => {
  const evalResults: Array<Record<string, unknown>> = []

  afterAll(async () => {
    await mkdir('storage/evals', { recursive: true })
    const reportPath = `storage/evals/${new Date().toISOString().replace(/[:.]/g, '-')}.json`
    await writeFile(reportPath, JSON.stringify(evalResults, null, 2))
    console.log(`relatório: ${reportPath}`)
  })

  for (const evalCase of evalCases) {
    for (const variant of Object.values(EvalVariantEnum)) {
      for (let repeat = 1; repeat <= REPEATS; repeat++) {
        it(`${evalCase.name} [${variant} ${repeat}]`, async () => {
          const workspacePath = await createWorkspace(evalCase.files ?? {})
          try {
            const evalRun = await evalCase.run(workspacePath, variant === EvalVariantEnum.BEFORE ? buildPreviousDefinition : (definition) => definition)
            const checks = await evalCase.check(evalRun)
            evalResults.push({
              case: evalCase.name,
              variant,
              repeat,
              checks,
              tools: evalRun.tools,
              durationMs: evalRun.metrics.durationMs,
              turns: evalRun.metrics.turns,
              tokenUsage: evalRun.metrics.tokenUsage,
              estimatedCostUsd: evalRun.metrics.estimatedCostUsd,
              output: evalRun.output,
            })
            // A variante anterior serve de comparação: só a atual pode reprovar a avaliação.
            if (variant === EvalVariantEnum.AFTER) expect(Object.entries(checks).filter(([, passed]) => !passed)).toEqual([])
          } finally {
            await removeWorkspace(workspacePath)
          }
        })
      }
    }
  }
})
