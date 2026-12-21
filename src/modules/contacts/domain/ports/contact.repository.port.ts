import { RepositoryPort } from '../../../../shared/domain/ports/repository.port.js'
import { ContactEntity } from '../entities/contact.entity.js'
import { ContactFilterType } from '../types/contact-filter.type.js'

export abstract class ContactRepositoryPort extends RepositoryPort<ContactEntity, ContactFilterType> {
  abstract saveByPhone(contactEntity: ContactEntity): Promise<void>
}
