import 'reflect-metadata'
import 'dotenv/config'
import { readFile } from 'node:fs/promises'
import { TrelloBoardAdapter } from '../dist/modules/project-management/infrastructure/trello/trello-board.adapter.js'

const tasks = JSON.parse(await readFile(new URL('../docs/nous-operacoes-trello.json', import.meta.url), 'utf8'))
const mode = process.argv.slice(2).join(' ')
if (!['', '--dry-run', '--apply', '--offline'].includes(mode)) throw Error('Use --dry-run, --offline ou --apply')
const offline = mode === '--offline'
const board = offline
  ? new (await import('../dist/modules/project-management/infrastructure/trello/in-memory-project-board.adapter.js')).InMemoryProjectBoardAdapter()
  : new TrelloBoardAdapter()
const apply = mode === '--apply' || offline
const unique = (items, message) => {
  if (items.length !== 1) throw new Error(message)
  return items[0]
}
async function sync() {
  if (!board.isEnabled() || !board.findWorkspaceId()) throw new Error('Integração ou workspace indisponível')
  const boards = await board.listBoards(board.findWorkspaceId())
  const target = unique(
    boards.filter((b) => !b.closed && b.name.trim().toUpperCase() === 'NOUS'),
    'Quadro NOUS ausente ou ambíguo',
  )
  const lists = await board.listLists(target.id)
  const list = unique(
    lists.filter((l) => !l.closed && l.name === '06. Em revisão'),
    'Lista de revisão ausente ou ambígua',
  )
  const cards = await board.listCards(target.id)
  const actions = tasks.map((task) => {
    const name = '[' + task.ref + '] ' + task.title
    const matches = cards.filter(
      (c) =>
        c.name.includes('[' + task.ref + ']') || c.name.trim().toLowerCase() === task.title.toLowerCase() || c.description?.includes('NOUS-REF ' + task.ref),
    )
    const found = matches.length ? unique(matches, 'Cartão ambíguo') : undefined
    if (found && (found.closed || found.name !== name || !found.description?.includes('NOUS-REF ' + task.ref)))
      throw Error('Possível duplicata. Confira ' + task.ref)
    const description = [
      'Projeto NOUS · Evolução da arquitetura operacional',
      'Responsável · Codex',
      'Escopo · ' + task.title,
      'Aceite · ' + task.acceptance,
      'Evidências · ' + task.evidence,
      'Impedimento · O ambiente de implementação não permitiu validar serviços externos. Conferir em integração antes de concluir.',
      'NOUS-REF ' + task.ref,
    ].join('\n\n')
    return { ref: task.ref, name, description, found }
  })
  for (const { ref, name, description, found } of actions) {
    if (found) console.log(ref, 'existente', found.id)
    else if (!apply) console.log(ref, 'criação pendente')
    else {
      const card = await board.createCard({ name, description, listId: list.id, labelIds: [] })
      console.log(ref, 'criado', card.id)
    }
  }
}
async function run() {
  if (!offline) return sync()
  console.log('Simulação em memória. Nenhum acesso ao Trello real.')
  const testBoard = await board.createBoard('local', 'NOUS')
  await board.createList(testBoard.id, '06. Em revisão', 1)
  await sync()
  await sync()
  if ((await board.listCards(testBoard.id)).length !== tasks.length) throw Error('Quantidade divergente')
}
run().catch((error) => {
  const safe = /^(Quadro NOUS|Lista de revisão|Cartão ambíguo|Possível duplicata|Integração ou workspace|Falha de DNS)/.test(error.message)
  console.error(safe ? error.message : 'Sincronização interrompida. ' + (error.cause?.code ?? 'Confira a conexão com o Trello.'))
  process.exitCode = 1
})
