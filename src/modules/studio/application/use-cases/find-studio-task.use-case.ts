import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { StudioReadRepositoryPort } from '../../domain/ports/studio-read.repository.port.js'
import type { StudioTaskDetailType } from '../../domain/types/studio.type.js'

@Injectable()
export class FindStudioTaskUseCase implements UseCasePort<string, StudioTaskDetailType> {
  constructor(private readonly studioReadRepository: StudioReadRepositoryPort) {}

  async execute(code: string): Promise<StudioTaskDetailType> {
    const studioTaskDetail = await this.studioReadRepository.findTaskByCode(code)
    if (!studioTaskDetail) throw new DomainException('find-studio-task', 'task not found', 'no task with code ' + code, ExceptionStatusEnum.NOT_FOUND)
    return studioTaskDetail
  }
}
