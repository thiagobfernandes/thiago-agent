import { Column, Entity, Index, PrimaryColumn } from 'typeorm'
import { ContactEntity } from '../../domain/entities/contact.entity.js'

@Entity('contacts')
@Index('idx_contacts_phone', ['phone'], { unique: true })
export class ContactOrmEntity {
  @PrimaryColumn({ type: 'uuid', name: 'id' })
  id: string

  @Column({ type: 'text', name: 'phone' })
  phone: string

  @Column({ type: 'text', name: 'name', nullable: true })
  name: string | null

  @Column({ type: 'timestamptz', name: 'created_at' })
  createdAt: Date

  @Column({ type: 'timestamptz', name: 'last_contact_at' })
  lastContactAt: Date

  static fromModel(contactEntity: ContactEntity): ContactOrmEntity {
    const contactProps = contactEntity.toProps()
    const contactOrmEntity = new ContactOrmEntity()
    contactOrmEntity.id = contactProps.id
    contactOrmEntity.phone = contactProps.phone
    contactOrmEntity.name = contactProps.name ?? null
    contactOrmEntity.createdAt = contactProps.createdAt
    contactOrmEntity.lastContactAt = contactProps.lastContactAt
    return contactOrmEntity
  }

  toModel(): ContactEntity {
    return ContactEntity.restore({
      id: this.id,
      phone: this.phone,
      name: this.name ?? undefined,
      createdAt: this.createdAt,
      lastContactAt: this.lastContactAt,
    })
  }
}
