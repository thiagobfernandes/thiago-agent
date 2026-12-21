import { Injectable } from '@nestjs/common'
import { BaseRepository } from '../../../../shared/infrastructure/database/base.repository.js'
import { TransactionalManager } from '../../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { ContactEntity } from '../../domain/entities/contact.entity.js'
import { ContactRepositoryPort } from '../../domain/ports/contact.repository.port.js'
import { ContactFilterType } from '../../domain/types/contact-filter.type.js'
import { ContactOrmEntity } from './contact.orm-entity.js'

@Injectable()
export class ContactTypeormRepository extends BaseRepository<ContactOrmEntity, ContactEntity, ContactFilterType> implements ContactRepositoryPort {
  protected readonly resourceName = 'Contact'
  protected readonly resourceLabel = 'Contato'

  constructor(transactionalManager: TransactionalManager) {
    super(transactionalManager, ContactOrmEntity)
  }

  // Um único comando: duas mensagens simultâneas do mesmo número não duplicam nem falham.
  // Sem nome na mensagem, o nome já salvo é mantido.
  async saveByPhone(contactEntity: ContactEntity): Promise<void> {
    const updatedColumns = contactEntity.name ? ['name', 'last_contact_at'] : ['last_contact_at']
    await this.repository.createQueryBuilder().insert().values(ContactOrmEntity.fromModel(contactEntity)).orUpdate(updatedColumns, ['phone']).execute()
  }
}
