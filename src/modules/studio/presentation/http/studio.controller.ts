import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from '@nestjs/common'
import { ResponseDTO } from '../../../../shared/presentation/http/dtos/response.dto.js'
import type { StudioCommandOutputDTO } from '../../application/use-cases/send-studio-command.use-case.js'
import { FindStudioAgentRunsUseCase } from '../../application/use-cases/find-studio-agent-runs.use-case.js'
import { FindStudioAgentsUseCase } from '../../application/use-cases/find-studio-agents.use-case.js'
import { FindStudioConversationUseCase } from '../../application/use-cases/find-studio-conversation.use-case.js'
import { FindStudioInboxUseCase } from '../../application/use-cases/find-studio-inbox.use-case.js'
import { FindStudioOverviewUseCase } from '../../application/use-cases/find-studio-overview.use-case.js'
import { FindStudioProjectsUseCase } from '../../application/use-cases/find-studio-projects.use-case.js'
import { FindStudioTaskUseCase } from '../../application/use-cases/find-studio-task.use-case.js'
import { FindStudioTasksUseCase } from '../../application/use-cases/find-studio-tasks.use-case.js'
import { SendStudioCommandUseCase } from '../../application/use-cases/send-studio-command.use-case.js'
import type {
  StudioAgentRunType,
  StudioAgentType,
  StudioInboxType,
  StudioMessageType,
  StudioOverviewType,
  StudioProjectType,
  StudioTaskDetailType,
  StudioTaskType,
} from '../../domain/types/studio.type.js'
import { StudioAccessGuard } from './guards/studio-access.guard.js'
import type { StudioCommandBodyType, StudioConversationQueryType, StudioRunsQueryType, StudioTasksQueryType } from './schemas/studio.schema.js'
import { StudioSchema } from './schemas/studio.schema.js'

const STATUS_SEPARATOR = ','

@Controller('studio')
@UseGuards(StudioAccessGuard)
export class StudioController {
  constructor(
    private readonly findStudioOverviewUseCase: FindStudioOverviewUseCase,
    private readonly findStudioProjectsUseCase: FindStudioProjectsUseCase,
    private readonly findStudioTasksUseCase: FindStudioTasksUseCase,
    private readonly findStudioTaskUseCase: FindStudioTaskUseCase,
    private readonly findStudioInboxUseCase: FindStudioInboxUseCase,
    private readonly findStudioAgentRunsUseCase: FindStudioAgentRunsUseCase,
    private readonly findStudioAgentsUseCase: FindStudioAgentsUseCase,
    private readonly findStudioConversationUseCase: FindStudioConversationUseCase,
    private readonly sendStudioCommandUseCase: SendStudioCommandUseCase,
  ) {}

  @Get('overview')
  @HttpCode(HttpStatus.OK)
  async findOverview(): Promise<ResponseDTO<StudioOverviewType>> {
    return new ResponseDTO(HttpStatus.OK, 'Overview retrieved', await this.findStudioOverviewUseCase.execute())
  }

  @Get('projects')
  @HttpCode(HttpStatus.OK)
  async findProjects(): Promise<ResponseDTO<StudioProjectType[]>> {
    return new ResponseDTO(HttpStatus.OK, 'Projects retrieved', await this.findStudioProjectsUseCase.execute())
  }

  @Get('tasks')
  @HttpCode(HttpStatus.OK)
  async findTasks(@Query({ schema: StudioSchema.tasksQuery }) studioTasksQuery: StudioTasksQueryType): Promise<ResponseDTO<StudioTaskType[]>> {
    const studioTasks = await this.findStudioTasksUseCase.execute({
      projectSlug: studioTasksQuery.project,
      offset: studioTasksQuery.offset,
      statuses: studioTasksQuery.status?.split(STATUS_SEPARATOR).filter(Boolean),
      limit: studioTasksQuery.limit,
    })
    return new ResponseDTO(HttpStatus.OK, 'Tasks retrieved', studioTasks)
  }

  @Get('tasks/:code')
  @HttpCode(HttpStatus.OK)
  async findTask(@Param('code', { schema: StudioSchema.taskCode }) code: string): Promise<ResponseDTO<StudioTaskDetailType>> {
    return new ResponseDTO(HttpStatus.OK, 'Task retrieved', await this.findStudioTaskUseCase.execute(code))
  }

  @Get('inbox')
  @HttpCode(HttpStatus.OK)
  async findInbox(): Promise<ResponseDTO<StudioInboxType>> {
    return new ResponseDTO(HttpStatus.OK, 'Inbox retrieved', await this.findStudioInboxUseCase.execute())
  }

  @Get('runs')
  @HttpCode(HttpStatus.OK)
  async findRuns(@Query({ schema: StudioSchema.runsQuery }) studioRunsQuery: StudioRunsQueryType): Promise<ResponseDTO<StudioAgentRunType[]>> {
    const studioAgentRuns = await this.findStudioAgentRunsUseCase.execute({
      agentId: studioRunsQuery.agent,
      status: studioRunsQuery.status,
      limit: studioRunsQuery.limit,
    })
    return new ResponseDTO(HttpStatus.OK, 'Runs retrieved', studioAgentRuns)
  }

  @Get('agents')
  @HttpCode(HttpStatus.OK)
  async findAgents(): Promise<ResponseDTO<StudioAgentType[]>> {
    return new ResponseDTO(HttpStatus.OK, 'Agents retrieved', await this.findStudioAgentsUseCase.execute())
  }

  @Get('conversation')
  @HttpCode(HttpStatus.OK)
  async findConversation(
    @Query({ schema: StudioSchema.conversationQuery }) studioConversationQuery: StudioConversationQueryType,
  ): Promise<ResponseDTO<StudioMessageType[]>> {
    return new ResponseDTO(HttpStatus.OK, 'Conversation retrieved', await this.findStudioConversationUseCase.execute(studioConversationQuery))
  }

  @Post('commands')
  @HttpCode(HttpStatus.ACCEPTED)
  async sendCommand(@Body({ schema: StudioSchema.commandBody }) studioCommandBody: StudioCommandBodyType): Promise<ResponseDTO<StudioCommandOutputDTO>> {
    return new ResponseDTO(HttpStatus.ACCEPTED, 'Command accepted', await this.sendStudioCommandUseCase.execute(studioCommandBody))
  }
}
