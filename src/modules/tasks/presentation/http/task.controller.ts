import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, UseGuards } from '@nestjs/common'
import type { PagedRequestType } from '../../../../shared/domain/types/find-many-options.type.js'
import { PagedDataDTO } from '../../../../shared/presentation/http/dtos/paged-data.dto.js'
import { ResponseDTO } from '../../../../shared/presentation/http/dtos/response.dto.js'
import { TaskOutputDTO } from '../../application/dtos/task-output.dto.js'
import { CreateTaskUseCase } from '../../application/use-cases/create-task.use-case.js'
import { FindManyTasksUseCase } from '../../application/use-cases/find-many-tasks.use-case.js'
import { FindTaskByIdUseCase } from '../../application/use-cases/find-task-by-id.use-case.js'
import { TaskOriginEnum } from '../../domain/enums/task-origin.enum.js'
import type { TaskFilterType } from '../../domain/types/task-filter.type.js'
import { ApiKeyGuard } from './guards/api-key.guard.js'
import type { CreateTaskBodyType } from './schemas/task.schema.js'
import { TaskSchema } from './schemas/task.schema.js'

@Controller('tasks')
@UseGuards(ApiKeyGuard)
export class TaskController {
  constructor(
    private readonly createTaskUseCase: CreateTaskUseCase,
    private readonly findTaskByIdUseCase: FindTaskByIdUseCase,
    private readonly findManyTasksUseCase: FindManyTasksUseCase,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body({ schema: TaskSchema.createTaskBody }) createTaskBody: CreateTaskBodyType): Promise<ResponseDTO<TaskOutputDTO>> {
    const taskOutputDTO = await this.createTaskUseCase.execute({ ...createTaskBody, origin: TaskOriginEnum.API })
    return new ResponseDTO(HttpStatus.CREATED, 'Task created', taskOutputDTO)
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  async findMany(@Query({ schema: TaskSchema.listQuery }) pagedRequest: PagedRequestType<TaskFilterType>): Promise<ResponseDTO<PagedDataDTO<TaskOutputDTO>>> {
    const [taskOutputDTOs, count] = await this.findManyTasksUseCase.execute(pagedRequest)
    return new ResponseDTO(HttpStatus.OK, 'Tasks retrieved', new PagedDataDTO(taskOutputDTOs, pagedRequest.page, pagedRequest.pageSize, count))
  }

  @Get(':taskId')
  @HttpCode(HttpStatus.OK)
  async findOneById(@Param('taskId', { schema: TaskSchema.taskId }) taskId: string): Promise<ResponseDTO<TaskOutputDTO>> {
    const taskOutputDTO = await this.findTaskByIdUseCase.execute(taskId)
    return new ResponseDTO(HttpStatus.OK, 'Task retrieved', taskOutputDTO)
  }
}
