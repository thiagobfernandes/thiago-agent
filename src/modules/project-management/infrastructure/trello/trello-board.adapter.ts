import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'
import { Injectable } from '@nestjs/common'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { ProjectBoardPort } from '../../domain/ports/project-board.port.js'
import type {
  BoardActionType,
  BoardChecklistType,
  BoardCardInputType,
  BoardCardType,
  BoardCardUpdateType,
  BoardLabelType,
  BoardListType,
  BoardMemberType,
  BoardType,
  BoardWorkspaceType,
} from '../../domain/types/project-board.type.js'
import { TrelloEnvironmentSchema } from './trello-environment.schema.js'

const id = z.string().trim().min(1)
const reference = z.object({ id })
const named = reference.extend({ name: z.string() })
const structure = named.extend({ closed: z.boolean() })
const labelResponse = named.extend({ color: z.string().nullable() })
const cardResponse = structure.extend({
  due: z.iso.datetime({ offset: true }).nullish(),
  dueComplete: z.boolean().optional(),
  desc: z.string().optional(),
  idList: id,
  idLabels: z.array(id),
})
const checklistResponse = named.extend({ checkItems: z.array(named.extend({ state: z.enum(['complete', 'incomplete']) })) })
const actionResponse = reference.extend({
  type: z.string(),
  date: z.string(),
  data: z
    .object({
      card: reference.optional(),
      listAfter: reference.optional(),
      text: z.string().optional(),
    })
    .optional(),
})
const memberResponse = reference.extend({ username: z.string(), fullName: z.string().optional() })
const webhookResponse = reference.extend({ callbackURL: z.string(), idModel: id, active: z.boolean() })
type TrelloCardResponseType = z.infer<typeof cardResponse>

const MAX_RETRY_DELAY_MS = 30_000
const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504])
// Escritas só são repetidas em 429, cuja resposta do servidor confirma que a operação não foi aceita.
const RETRYABLE_WRITE_STATUS_CODES = new Set([429])

@Injectable()
export class TrelloBoardAdapter extends ProjectBoardPort {
  private readonly environment = createEnvironment(TrelloEnvironmentSchema)

  isEnabled(): boolean {
    return this.environment.TRELLO_ENABLED
  }

  findWorkspaceId(): string | undefined {
    return this.environment.TRELLO_WORKSPACE_ID || undefined
  }

  async listWorkspaces(): Promise<BoardWorkspaceType[]> {
    const workspaces = await this.read(named.extend({ displayName: z.string().optional() }).array(), 'GET', '/members/me/organizations', {
      fields: 'id,displayName,name',
    })
    return workspaces.map(({ id, displayName, name }) => ({ id, name: displayName || name }))
  }

  async listMemberBoards(): Promise<BoardType[]> {
    const boards = await this.read(structure.array(), 'GET', '/members/me/boards', { fields: 'name,closed', filter: 'open' })
    return boards.map(({ id, name, closed }) => ({ id, name, closed }))
  }

  async ensureWebhook(boardId: string, dryRun: boolean) {
    const callbackURL = this.environment.TRELLO_WEBHOOK_CALLBACK_URL
    if (!callbackURL || !this.environment.TRELLO_APP_SECRET) throw new Error('Configure callback e segredo do Trello')
    const hooks = await this.read(webhookResponse.array(), 'GET', '/tokens/' + encodeURIComponent(this.environment.TRELLO_TOKEN) + '/webhooks')
    const hook = hooks.find((h) => h.idModel === boardId && h.callbackURL === callbackURL)
    if (hook) return { boardId, action: hook.active ? 'reuse' : 'inactive', id: hook.id }
    if (dryRun) return { boardId, action: 'create' }
    const created = await this.read(reference, 'POST', '/webhooks', { idModel: boardId, callbackURL, description: 'NOUS' })
    return { boardId, action: 'created', id: created.id }
  }

  async listBoards(workspaceId: string): Promise<BoardType[]> {
    const boards = await this.read(structure.array(), 'GET', `/organizations/${encodeURIComponent(workspaceId)}/boards`, {
      fields: 'id,name,closed',
      filter: 'all',
    })
    return boards.map(({ id, name, closed }) => ({ id, name, closed }))
  }

  async createBoard(workspaceId: string, name: string): Promise<BoardType> {
    const board = await this.read(structure, 'POST', '/boards', {
      idOrganization: workspaceId,
      name,
      defaultLists: false,
      defaultLabels: false,
      prefs_permissionLevel: 'private',
    })
    return { id: board.id, name: board.name, closed: board.closed }
  }

  async listLists(boardId: string): Promise<BoardListType[]> {
    const lists = await this.read(structure.array(), 'GET', `/boards/${encodeURIComponent(boardId)}/lists`, {
      fields: 'id,name,closed',
      filter: 'all',
    })
    return lists.map(({ id, name, closed }) => ({ id, name, closed }))
  }

  async createList(boardId: string, name: string, position: number): Promise<BoardListType> {
    const list = await this.read(structure, 'POST', '/lists', { idBoard: boardId, name, pos: position })
    return { id: list.id, name: list.name, closed: list.closed }
  }

  async listLabels(boardId: string): Promise<BoardLabelType[]> {
    const labels = await this.read(labelResponse.array(), 'GET', `/boards/${encodeURIComponent(boardId)}/labels`, {
      fields: 'id,name,color',
      limit: 1000,
    })
    return labels.map(({ id, name, color }) => ({ id, name, color: color ?? undefined }))
  }

  async createLabel(boardId: string, name: string, color: string): Promise<BoardLabelType> {
    const label = await this.read(labelResponse, 'POST', `/boards/${encodeURIComponent(boardId)}/labels`, { name, color })
    return { id: label.id, name: label.name, color: label.color ?? undefined }
  }

  async listCards(boardId: string): Promise<BoardCardType[]> {
    const cards = await this.read(cardResponse.array(), 'GET', `/boards/${encodeURIComponent(boardId)}/cards`, {
      fields: 'id,name,idList,idLabels,closed,desc,due,dueComplete',
      filter: 'all',
    })
    return cards.map(mapCard)
  }

  async createCard(input: BoardCardInputType): Promise<BoardCardType> {
    const card = await this.read(cardResponse, 'POST', '/cards', {
      idList: input.listId,
      name: input.name,
      desc: input.description,
      idLabels: input.labelIds.join(','),
      due: input.due,
    })
    return mapCard(card)
  }

  async updateCard(cardId: string, update: BoardCardUpdateType): Promise<void> {
    await this.request('PUT', `/cards/${encodeURIComponent(cardId)}`, {
      ...(update.name === undefined ? {} : { name: update.name }),
      ...(update.description === undefined ? {} : { desc: update.description }),
      ...(update.labelIds === undefined ? {} : { idLabels: update.labelIds.join(',') }),
      ...(update.listId === undefined ? {} : { idList: update.listId }),
      ...(update.due === undefined ? {} : { due: update.due }),
      ...(update.closed === undefined ? {} : { closed: update.closed }),
      ...(update.dueComplete === undefined ? {} : { dueComplete: update.dueComplete }),
    })
  }

  async addLabelToCard(cardId: string, labelId: string): Promise<void> {
    await this.request('POST', `/cards/${encodeURIComponent(cardId)}/idLabels`, { value: labelId })
  }

  async listChecklists(cardId: string): Promise<BoardChecklistType[]> {
    return this.read(checklistResponse.array(), 'GET', '/cards/' + encodeURIComponent(cardId) + '/checklists', {
      checkItems: 'all',
      checkItem_fields: 'name,state',
    })
  }

  async updateChecklistItem(cardId: string, itemId: string, checked: boolean): Promise<void> {
    await this.request('PUT', '/cards/' + encodeURIComponent(cardId) + '/checkItem/' + encodeURIComponent(itemId), {
      state: checked ? 'complete' : 'incomplete',
    })
  }

  async createChecklist(cardId: string, name: string): Promise<string> {
    const checklist = await this.read(reference, 'POST', '/checklists', { idCard: cardId, name })
    return checklist.id
  }

  async addChecklistItem(checklistId: string, name: string, checked: boolean): Promise<void> {
    await this.request('POST', `/checklists/${encodeURIComponent(checklistId)}/checkItems`, { name, checked })
  }

  async addComment(cardId: string, text: string): Promise<void> {
    await this.request('POST', `/cards/${encodeURIComponent(cardId)}/actions/comments`, { text })
  }

  async listBoardActions(boardId: string, since?: Date): Promise<BoardActionType[]> {
    const actions = await this.read(actionResponse.array(), 'GET', `/boards/${encodeURIComponent(boardId)}/actions`, {
      filter: 'createCard,updateCard,commentCard',
      limit: 1000,
      ...(since ? { since: since.toISOString() } : {}),
    })
    return actions.map((action) => ({
      id: action.id,
      type: action.type,
      date: action.date,
      cardId: action.data?.card?.id,
      listAfterId: action.data?.listAfter?.id,
      text: action.data?.text,
    }))
  }

  async listBoardMembers(boardId: string): Promise<BoardMemberType[]> {
    const members = await this.read(memberResponse.array(), 'GET', `/boards/${encodeURIComponent(boardId)}/members`, {
      fields: 'id,username,fullName',
    })
    return members.map(({ id, username, fullName }) => ({ id, username, fullName }))
  }

  private async read<T>(
    schema: z.ZodType<T>,
    method: 'GET' | 'POST',
    resource: string,
    parameters?: Record<string, string | number | boolean | undefined>,
  ): Promise<T> {
    const result = schema.safeParse(await this.request(method, resource, parameters))
    if (!result.success) throw new TrelloIntegrationError('Resposta inválida do Trello')
    return result.data
  }

  private async request(
    method: 'GET' | 'POST' | 'PUT',
    resource: string,
    parameters: Record<string, string | number | boolean | undefined> = {},
  ): Promise<unknown> {
    if (!this.isEnabled()) throw new TrelloIntegrationError('Trello integration is disabled')
    const baseUrl = new URL(this.environment.TRELLO_BASE_URL)
    if (baseUrl.username || baseUrl.password || baseUrl.search || baseUrl.hash || (baseUrl.protocol !== 'https:' && baseUrl.hostname !== 'localhost')) {
      throw new TrelloIntegrationError('Trello API base URL must use HTTPS')
    }

    const url = new URL(resource.replace(/^\//u, ''), `${baseUrl.toString().replace(/\/$/u, '')}/`)
    const headers = {
      accept: 'application/json',
      authorization: `OAuth oauth_consumer_key="${this.environment.TRELLO_KEY}", oauth_token="${this.environment.TRELLO_TOKEN}"`,
    }
    const body = new URLSearchParams()
    for (const [key, value] of Object.entries(parameters)) {
      if (value !== undefined) body.set(key, String(value))
    }

    const maxAttempts = this.environment.TRELLO_MAX_RETRIES + 1
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const request = await fetch(method === 'GET' ? withQuery(url, body) : url, {
          method,
          headers,
          redirect: 'error',
          ...(method === 'GET' ? {} : { body }),
          signal: AbortSignal.timeout(this.environment.TRELLO_TIMEOUT_MS),
        })
        if (request.ok) {
          if (request.status === 204) return undefined
          return await request.json()
        }
        const retryableStatuses = method === 'GET' ? RETRYABLE_STATUS_CODES : RETRYABLE_WRITE_STATUS_CODES
        if (!retryableStatuses.has(request.status) || attempt === maxAttempts) {
          throw new TrelloIntegrationError(mapTrelloStatus(request.status))
        }
        await delay(getRetryDelay(attempt, request.headers.get('retry-after')))
      } catch (error) {
        if (error instanceof TrelloIntegrationError) throw error
        if (method !== 'GET' || attempt === maxAttempts) {
          const cause = error instanceof Error ? error.cause : undefined
          if (cause && typeof cause === 'object' && 'code' in cause && (cause.code === 'EAI_AGAIN' || cause.code === 'ENOTFOUND'))
            throw new TrelloIntegrationError('Falha de DNS ao acessar o Trello. Confira a conexão de rede.')
          throw new TrelloIntegrationError('Trello request failed')
        }
        await delay(getRetryDelay(attempt))
      }
    }
    throw new TrelloIntegrationError('Trello request failed')
  }
}

export class TrelloIntegrationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TrelloIntegrationError'
  }
}

function withQuery(url: URL, parameters: URLSearchParams): URL {
  const requestUrl = new URL(url)
  requestUrl.search = parameters.toString()
  return requestUrl
}

function getRetryDelay(attempt: number, retryAfter?: string | null): number {
  if (retryAfter) {
    const retryAfterMs = Number(retryAfter) * 1000
    if (Number.isFinite(retryAfterMs)) return Math.min(retryAfterMs, MAX_RETRY_DELAY_MS)
    const retryAt = Date.parse(retryAfter)
    if (Number.isFinite(retryAt)) return Math.min(Math.max(0, retryAt - Date.now()), MAX_RETRY_DELAY_MS)
  }
  return Math.min(500 * 2 ** (attempt - 1), MAX_RETRY_DELAY_MS)
}

function mapTrelloStatus(statusCode: number): string {
  if (statusCode === 401 || statusCode === 403) return 'Trello authentication or permissions rejected the request'
  if (statusCode === 404) return 'Trello resource was not found'
  if (statusCode === 429) return 'Trello rate limit was reached'
  if (statusCode >= 500) return 'Trello service is temporarily unavailable'
  return 'Trello request was rejected'
}

function mapCard(card: TrelloCardResponseType): BoardCardType {
  return {
    id: card.id,
    name: card.name,
    description: card.desc,
    due: card.due ?? undefined,
    dueComplete: card.dueComplete,
    listId: card.idList,
    labelIds: card.idLabels,
    closed: card.closed,
  }
}
