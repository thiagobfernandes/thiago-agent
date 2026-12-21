import { createHmac, timingSafeEqual } from 'node:crypto'
import { Controller, Head, Headers, HttpCode, NotFoundException, Post, Req, UnauthorizedException } from '@nestjs/common'
import { createEnvironment } from '../../../shared/infrastructure/configuration/environment.configuration.js'
import { TrelloEnvironmentSchema } from '../infrastructure/trello/trello-environment.schema.js'
import { TrelloEventService } from '../application/services/trello-event.service.js'

@Controller('webhooks/trello')
export class TrelloWebhookController {
  private readonly config = createEnvironment(TrelloEnvironmentSchema)
  constructor(private readonly events: TrelloEventService) {}
  @Head()
  @HttpCode(200)
  ready() {
    if (!this.config.TRELLO_ENABLED || !this.config.TRELLO_APP_SECRET || !this.config.TRELLO_WEBHOOK_CALLBACK_URL) throw new NotFoundException()
  }
  @Post()
  @HttpCode(200)
  async receive(@Req() req: { rawBody?: Buffer }, @Headers('x-trello-webhook') signature?: string) {
    this.ready()
    if (!req.rawBody || !signature) throw new UnauthorizedException()
    const expected = createHmac('sha1', this.config.TRELLO_APP_SECRET).update(req.rawBody).update(this.config.TRELLO_WEBHOOK_CALLBACK_URL).digest('base64')
    const actual = Buffer.from(signature)
    if (actual.length !== expected.length || !timingSafeEqual(actual, Buffer.from(expected))) throw new UnauthorizedException()
    await this.events.receive(JSON.parse(req.rawBody.toString('utf8')))
  }
}
