import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq'
import { OnApplicationBootstrap } from '@nestjs/common'
import { Job, Queue } from 'bullmq'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { OutboxHandlerRegistry, OutboxHandlerOutcomeEnum } from '../../../../shared/outbox/index.js'
import { UnitOfWorkPort } from '../../../../shared/application/ports/unit-of-work.port.js'
import { AgentMessageTypeEnum, SendAgentMessageUseCase } from '../../../agent-communication/index.js'
import { AtlasService, ProjectRepositoryPort, ProjectManagementEnvironmentSchema } from '../../../project-management/index.js'
import { SendWhatsAppMessageUseCase, WhatsAppEnvironmentSchema } from '../../../whatsapp/index.js'

export const REPORT_QUEUE = 'project-reports'
@Processor(REPORT_QUEUE, { concurrency: 1 })
export class ProjectReportProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly config = createEnvironment(ProjectManagementEnvironmentSchema)
  private readonly whatsapp = createEnvironment(WhatsAppEnvironmentSchema)
  constructor(
    @InjectQueue(REPORT_QUEUE) private readonly queue: Queue,
    private readonly projects: ProjectRepositoryPort,
    private readonly atlas: AtlasService,
    private readonly send: SendAgentMessageUseCase,
    private readonly notify: SendWhatsAppMessageUseCase,
    private readonly unit: UnitOfWorkPort,
    registry: OutboxHandlerRegistry,
  ) {
    super()
    registry.register('owner', async (message) => {
      const owner = this.whatsapp.WHATSAPP_OWNER_PHONE
      if (!this.whatsapp.WHATSAPP_ENABLED || !owner || !this.whatsapp.WHATSAPP_ALLOWED_PHONES.split(',').includes(owner))
        return OutboxHandlerOutcomeEnum.SKIPPED
      await this.notify.execute({ chatJid: owner + '@s.whatsapp.net', text: String(message.payload.text) })
      return OutboxHandlerOutcomeEnum.DONE
    })
  }
  private schedules() {
    const config = this.config
    return [
      { name: 'daily', enabled: config.PROJECT_DAILY_ENABLED, pattern: config.PROJECT_DAILY_CRON },
      { name: 'semanal', enabled: config.PROJECT_WEEKLY_REPORT_ENABLED, pattern: config.PROJECT_WEEKLY_CRON },
      { name: 'bloqueadas', enabled: config.PROJECT_BLOCKER_ALERTS_ENABLED, pattern: config.PROJECT_DAILY_CRON },
    ].filter((s) => s.enabled && config.PROJECT_MANAGEMENT_ENABLED && config.AGENT_PROJECT_MANAGER_ENABLED)
  }
  async onApplicationBootstrap() {
    for (const { name, pattern } of this.schedules())
      await this.queue.upsertJobScheduler('atlas-' + name, { pattern, tz: this.config.PROJECT_REPORT_TIMEZONE }, { name, opts: { removeOnComplete: true } })
  }
  async process(job: Job) {
    if (!this.schedules().some((s) => s.name === job.name)) return
    const channels = this.config.PROJECT_REPORT_CHANNELS
    for (const project of await this.projects.findAllActive()) {
      const content = await this.atlas.report(project, job.name)
      if (job.name === 'bloqueadas' && !content.includes('\n')) continue
      const channel = project.integrations.slack?.channelId
      const key = ['report', job.name, job.id, project.id].join(':')
      if (channels !== 'whatsapp' && channel)
        await this.unit.run(() =>
          this.send.execute({
            projectId: project.id,
            senderAgentId: 'project_manager',
            type: AgentMessageTypeEnum.DAILY_REPORT,
            correlationId: key,
            dedupeKey: key,
            externalChannel: channel,
            content,
          }),
        )
      const owner = this.whatsapp.WHATSAPP_OWNER_PHONE
      if (channels !== 'slack' && this.whatsapp.WHATSAPP_ENABLED && owner && this.whatsapp.WHATSAPP_ALLOWED_PHONES.split(',').includes(owner))
        await this.notify.execute({ chatJid: owner + '@s.whatsapp.net', text: content })
    }
  }
}
