import { Inject, Injectable } from '@nestjs/common'
import { PROJECT_BOARD_LABELS, PROJECT_BOARD_LISTS } from '../../domain/constants/project-board-layout.constant.js'
import { ProjectBoardPort } from '../../domain/ports/project-board.port.js'
import { ProjectRepositoryPort } from '../../domain/ports/project.repository.port.js'
import type { TrelloProjectIntegrationType } from '../../domain/types/project-integrations.type.js'

type Step = { project: string; resource: 'board' | 'list' | 'label' | 'link'; name: string; action: 'create' | 'reuse' | 'link'; id?: string }
const normalize = (name: string) => name.trim().toLowerCase()
function match<T extends { id: string; name: string; closed?: boolean }>(items: T[], name: string, id?: string) {
  const matches = items.filter((item) => (id ? item.id === id : normalize(item.name) === normalize(name)))
  if (matches.length > 1 || matches[0]?.closed || (id && !matches.length)) throw new Error('Estrutura ambígua, arquivada ou vínculo ausente: ' + name)
  return matches[0] as T | undefined
}

@Injectable()
export class ProvisionBoardsService {
  constructor(
    private readonly board: ProjectBoardPort,
    @Inject(ProjectRepositoryPort) private readonly projects: Pick<ProjectRepositoryPort, 'findAllActive' | 'save'>,
  ) {}
  async execute(dryRun: boolean): Promise<Step[]> {
    const workspaces = await this.board.listWorkspaces()
    const workspace = this.board.findWorkspaceId() ?? (workspaces.length === 1 ? workspaces[0].id : undefined)
    if (!workspace || !workspaces.some((w) => w.id === workspace))
      throw new Error('Defina TRELLO_WORKSPACE_ID no .env com um dos IDs de npm run trello:inspect.')
    const boards = await this.board.listBoards(workspace)
    const projects = await this.projects.findAllActive()
    const steps: Step[] = []
    const used = new Set<string>()
    for (const project of projects) {
      const previous = project.integrations.trello
      let board = match(boards, project.name, previous?.boardId)
      const identity = board?.id ?? normalize(project.name)
      if (used.has(identity)) throw new Error('Quadro compartilhado por projetos diferentes')
      used.add(identity)
      const record = (resource: Step['resource'], name: string, id?: string) =>
        steps.push({ project: project.slug, resource, name, action: id ? 'reuse' : 'create', id })
      record('board', project.name, board?.id)
      if (!board && !dryRun) board = await this.board.createBoard(workspace, project.name)
      const lists = board ? await this.board.listLists(board.id) : []
      const labels = board ? await this.board.listLabels(board.id) : []
      const link: TrelloProjectIntegrationType = { boardId: board?.id ?? '', listIds: {}, labelIds: {} }
      for (const [position, list] of PROJECT_BOARD_LISTS.entries()) {
        let found = match(lists, list.name, previous?.listIds[list.status])
        record('list', list.name, found?.id)
        if (!found && board && !dryRun) found = await this.board.createList(board.id, list.name, (position + 1) * 16384)
        if (found) link.listIds[list.status] = found.id
      }
      // Documentation identifica tanto tipo quanto agente. Diferenciar pela cor quando os dois já existem.
      for (const label of PROJECT_BOARD_LABELS) {
        const pinned = previous?.labelIds[label.key]
        const candidates = labels.filter((l) => normalize(l.name) === normalize(label.name) && !Object.values(link.labelIds).includes(l.id))
        let found = match(pinned ? labels : candidates.length > 1 ? candidates.filter((l) => l.color === label.color) : candidates, label.name, pinned)
        record('label', label.name, found?.id)
        if (!found && board && !dryRun) found = await this.board.createLabel(board.id, label.name, label.color)
        if (found) link.labelIds[label.key] = found.id
      }
      const changed = !previous || PROJECT_BOARD_LISTS.some((l) => !previous.listIds[l.status]) || PROJECT_BOARD_LABELS.some((l) => !previous.labelIds[l.key])
      if (changed) {
        steps.push({ project: project.slug, resource: 'link', name: project.name, action: 'link', id: board?.id })
        if (!dryRun) {
          project.linkTrelloBoard(link)
          await this.projects.save(project)
        }
      }
    }
    return steps
  }
}
