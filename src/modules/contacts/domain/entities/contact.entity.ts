import { randomUUID } from 'node:crypto'
import { BaseEntity } from '../../../../shared/domain/entities/base.entity.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'

export type ContactPropsType = {
  id: string
  phone: string
  name?: string
  createdAt: Date
  lastContactAt: Date
}

export type CreateContactPropsType = Pick<ContactPropsType, 'phone' | 'name'>

const PHONE_PATTERN = /^\d{6,15}$/

export class ContactEntity extends BaseEntity<ContactPropsType> {
  private constructor(contactProps: ContactPropsType) {
    super(contactProps)
  }

  static create(createContactProps: CreateContactPropsType): ContactEntity {
    ContactEntity.validatePhone(createContactProps.phone)
    const now = new Date()
    return new ContactEntity({
      id: randomUUID(),
      phone: createContactProps.phone,
      name: createContactProps.name?.trim() || undefined,
      createdAt: now,
      lastContactAt: now,
    })
  }

  static restore(contactProps: ContactPropsType): ContactEntity {
    return new ContactEntity({ ...contactProps })
  }

  get phone(): string {
    return this.props.phone
  }

  get name(): string | undefined {
    return this.props.name
  }

  get lastContactAt(): Date {
    return this.props.lastContactAt
  }

  private static validatePhone(phone: string): void {
    if (!PHONE_PATTERN.test(phone)) {
      throw new DomainException('create-contact', 'invalid phone', 'phone must have only digits, with country code', ExceptionStatusEnum.UNPROCESSABLE)
    }
  }
}
