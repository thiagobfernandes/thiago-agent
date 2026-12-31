import { ACTIVITY_SQL } from '../../infrastructure/persistence/activity.sql.js'
import { Controller, Get, Query, Res, Headers, UseGuards, BadRequestException } from '@nestjs/common'
import { createHash } from 'node:crypto'
import type { FastifyReply } from 'fastify'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { StudioOwnerChannelPort } from '../../domain/ports/studio-owner-channel.port.js'
import { StudioAccessGuard } from './guards/studio-access.guard.js'
import { activity, type Phase } from '../../../../shared/agent-kit/domain/activity.js'

type Row = { actions: { seq: string; call: string; phase: Phase; at: string; details: ReturnType<typeof activity>['details'] }[] }
function project(row: Row) {
  const calls = new Map<string, string>()
  return {
    ...row,
    actions: row.actions.map(({ seq, call, phase, at, details: d }) => {
      const [before, after] = d.diff?.split('\n') ?? []
      const safe = activity({
        id: call,
        phase,
        tool: d.tool,
        input: { path: d.path, command: d.cmd, before: before?.slice(1), after: after?.slice(1) },
        output: d.result,
        range: { start: d.firstLine, count: d.lines },
        exitCode: d.exitCode,
      }).details
      if (safe.tool !== 'Ferramenta') calls.set(call, safe.tool)
      return { id: String(seq), call, at, phase, ...safe, tool: calls.get(call) ?? safe.tool }
    }),
  }
}
@Controller('studio/activity')
@UseGuards(StudioAccessGuard)
export class ActivityController {
  constructor(
    private readonly db: TransactionalManager,
    private readonly owner: StudioOwnerChannelPort,
  ) {}
  private async read(run?: string, scope?: string) {
    if (run !== undefined && !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(run)) throw new BadRequestException()
    if (scope !== undefined && (!run || !/^[\w.-]{1,64}$/.test(scope))) throw new BadRequestException()
    const manager = this.db.manager
    const runs = await manager.query<Row[]>(ACTIVITY_SQL, [run ?? null, scope ?? null])
    const owner = this.owner.cachedOwnerChatId?.()
    const [message] =
      !owner || run
        ? []
        : await manager.query<{ id: string }[]>(
            `SELECT m.id FROM conversation_messages m JOIN conversations c ON c.id=m.conversation_id WHERE c.requester_id=$1 AND c.channel='WHATSAPP' ORDER BY m.created_at DESC,m.id DESC LIMIT 1`,
            [owner],
          )
    return {
      runs: runs.map((row) => {
        const projected = project(row)
        if (run) return projected
        return { ...projected, actions: projected.actions.map(({ id, tool, phase, at }) => ({ id, tool, phase, at })) }
      }),
      message: message?.id,
    }
  }
  @Get()
  async snapshot(@Query('run') run?: string, @Query('project') scope?: string) {
    return { data: await this.read(run, scope) }
  }
  @Get('stream')
  async stream(@Res() reply: FastifyReply, @Headers('last-event-id') cursor?: string, @Query('run') run?: string, @Query('project') scope?: string) {
    const initial = await this.read(run, scope)
    const res = reply.raw
    if (res.destroyed) return
    reply.hijack()
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' })
    let timer: NodeJS.Timeout | undefined,
      last = cursor,
      beat = 0
    res.once('close', () => clearTimeout(timer))
    const tick = async (first?: typeof initial) => {
      try {
        if (res.destroyed) return
        if (res.writableNeedDrain) {
          res.destroy()
          return
        }
        const body = JSON.stringify(first ?? (await this.read(run, scope)))
        if (res.destroyed) return
        const id = createHash('sha256').update(body).digest('hex')
        // Cada quadro substitui o anterior. Um cursor desconhecido recebe a janela completa.
        if (id !== last || (!first && Date.now() - beat >= 10000)) {
          res.write(`id: ${id}\ndata: ${body}\n\n`)
          last = id
          beat = Date.now()
        } else if (first) {
          res.write(': resumed\n\n')
          beat = Date.now()
        }
        timer = setTimeout(() => void tick(), 500)
      } catch {
        res.end()
      }
    }
    await tick(initial)
  }
}
