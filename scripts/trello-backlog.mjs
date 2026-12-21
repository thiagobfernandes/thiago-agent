import { pathToFileURL } from 'node:url'
import 'reflect-metadata'
import { readFile } from 'node:fs/promises'
import { ProvisionBoardsService } from '../dist/modules/project-management/application/services/provision-boards.service.js'
import { ProjectEntity } from '../dist/modules/project-management/domain/entities/project.entity.js'
import { TrelloBoardAdapter } from '../dist/modules/project-management/infrastructure/trello/trello-board.adapter.js'

const activities = [
  [
    'Validar autenticação e permissões do Trello',
    'critical',
    'testing',
    'Confirmar leitura e escrita no workspace autorizado e testar o tratamento de acesso recusado sem expor credenciais.',
  ],
  [
    'Provisionar os cinco quadros',
    'critical',
    'infrastructure',
    'Confirmar Contexty, Orbita, Nimbus, tbfernandes e NOUS. Repetir a operação e conferir que os IDs foram preservados.',
  ],
  [
    'Configurar listas e etiquetas',
    'critical',
    'infrastructure',
    'Conferir nove listas e 19 etiquetas por quadro, distinguindo Documentation por tipo e agente.',
  ],
  [
    'Validar criação e movimentação de cartões',
    'critical',
    'testing',
    'Aprovar uma demanda de teste e acompanhar o mesmo cartão da fila de execução até a conclusão.',
  ],
  [
    'Integrar Atlas ao gerenciamento do Kanban',
    'high',
    'feature',
    'Consultar o quadro pelo MCP e conferir que só o proprietário libera execução pelo WhatsApp.',
  ],
  ['Sincronizar PostgreSQL e Trello', 'high', 'feature', 'Persistir os IDs e repetir a sincronização após uma falha parcial sem duplicar o cartão.'],
  [
    'Configurar webhooks e reconciliação',
    'high',
    'infrastructure',
    'Validar assinatura, descartar eventos duplicados e confirmar que comentários não iniciam execuções.',
  ],
  ['Validar checklists, comentários e prazos', 'medium', 'testing', 'Conferir itens, datas e comentários no cartão após uma nova sincronização.'],
  [
    'Testar fluxo completo pelo WhatsApp',
    'high',
    'testing',
    'Acompanhar pedido, aprovação, execução, revisão, documentação e resposta final com o mesmo código.',
  ],
  ['Documentar e homologar a integração', 'medium', 'documentation', 'Registrar resultados reais, limites e instruções para configuração e recuperação.'],
]

export async function populate(board, dryRun) {
  const catalog = JSON.parse(await readFile(new URL('../projects.example.json', import.meta.url), 'utf8'))
  const projects = catalog.map((entry) =>
    ProjectEntity.create({ status: 'active', priority: 'medium', availableAgents: [], objectives: [], settings: {}, ...entry }),
  )
  const provision = new ProvisionBoardsService(board, { findAllActive: async () => projects, save: async (project) => project })
  const steps = await provision.execute(true)
  const nous = projects.find((p) => p.slug === 'nous')
  const existingBoard = steps.find((step) => step.project === nous.slug && step.resource === 'board')?.id
  const identify = (cards) =>
    activities.map(([title, priority, type, acceptance], index) => {
      const ref = 'TRELLO-' + String(index + 1).padStart(3, '0')
      const name = '[' + ref + '] ' + title
      const marker = 'NOUS-BACKLOG ' + ref
      const matches = cards.filter((c) => c.name === title || c.name.startsWith('[' + ref + ']') || c.description?.split(/\r?\n/).includes(marker))
      const card = matches[0]
      if (matches.length > 1 || (card && (card.closed || ![name, title].includes(card.name.replace(/^\[NOUS-\d{3,}\] /, '')))))
        throw Error('Conflito ou cartão arquivado em ' + ref)
      return { name, priority, type, acceptance, marker, card }
    })
  const preview = identify(existingBoard ? await board.listCards(existingBoard) : [])
  if (dryRun)
    return {
      steps: steps.filter((step) => step.resource !== 'link'),
      propostas: preview.map(({ name, card }) => ({ name, action: card ? 'reuse' : 'create' })),
    }
  await provision.execute(false)
  const { boardId, listIds, labelIds } = nous.integrations.trello
  const planned = identify(await board.listCards(boardId))
  let created = 0
  for (const { name, priority, type, acceptance, marker, card } of planned) {
    if (card) continue
    const labels = [labelIds['priority:' + priority], labelIds['type:' + type]]
    if (!listIds.backlog || labels.some((l) => !l)) throw Error('Estrutura incompleta')
    await board.createCard({ listId: listIds.backlog, name, description: 'Critério de aceite\n' + acceptance + '\n\n' + marker, labelIds: labels })
    created++
  }
  const final = identify(await board.listCards(boardId))
  if (final.some(({ card }) => !card)) throw Error('Verificação incompleta. Repita a operação.')
  return { boardId, criados: created, reaproveitados: activities.length - created, verificados: activities.length }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2)
    if (args.length > 1 || !['--apply', '--dry-run'].includes(args[0])) throw Error('Escolha --apply ou --dry-run')
    const board = new TrelloBoardAdapter()
    if (!board.findWorkspaceId()) throw Error('Defina TRELLO_WORKSPACE_ID')
    console.log(JSON.stringify(await populate(board, args[0] === '--dry-run'), null, 2))
  } catch (error) {
    console.error(error.name === 'TrelloIntegrationError' || error.constructor === Error ? error.message : 'Confira a configuração local.')
    process.exitCode = 1
  }
}
