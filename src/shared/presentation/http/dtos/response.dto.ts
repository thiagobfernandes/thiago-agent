export class ResponseDTO<Data = unknown> {
  constructor(
    readonly statusCode: number,
    readonly message: string,
    readonly data?: Data,
  ) {}
}
