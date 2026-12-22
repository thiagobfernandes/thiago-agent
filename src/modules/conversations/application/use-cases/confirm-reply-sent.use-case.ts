import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import type { ConfirmReplySentDTO } from '../dtos/confirm-reply-sent.dto.js'
import { InboundEventService } from '../services/inbound-event.service.js'

// O canal confirma que enviou a resposta: uma reentrega do mesmo evento depois disso não reenvia nada.
@Injectable()
export class ConfirmReplySentUseCase implements UseCasePort<ConfirmReplySentDTO, void> {
  constructor(private readonly inboundEvents: InboundEventService) {}

  async execute(confirmReplySentDTO: ConfirmReplySentDTO): Promise<void> {
    await this.inboundEvents.markSent(confirmReplySentDTO)
  }
}
