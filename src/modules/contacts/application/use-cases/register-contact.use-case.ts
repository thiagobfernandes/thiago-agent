import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { ContactEntity } from '../../domain/entities/contact.entity.js'
import { ContactRepositoryPort } from '../../domain/ports/contact.repository.port.js'
import { RegisterContactDTO } from '../dtos/register-contact.dto.js'

@Injectable()
export class RegisterContactUseCase implements UseCasePort<RegisterContactDTO, void> {
  constructor(private readonly contactRepository: ContactRepositoryPort) {}

  async execute(registerContactDTO: RegisterContactDTO): Promise<void> {
    await this.contactRepository.saveByPhone(ContactEntity.create(registerContactDTO))
  }
}
