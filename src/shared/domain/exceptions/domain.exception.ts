import { ExceptionStatusEnum } from '../enums/exception-status.enum.js'

export class DomainException extends Error {
  constructor(
    readonly identifier: string,
    readonly description: string,
    readonly detail: string,
    readonly status: ExceptionStatusEnum = ExceptionStatusEnum.BAD_REQUEST,
  ) {
    super(detail)
    this.name = 'DomainException'
  }
}
