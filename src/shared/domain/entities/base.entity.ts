export type BaseEntityPropsType = {
  id: string
  createdAt: Date
}

export abstract class BaseEntity<Props extends BaseEntityPropsType> {
  protected constructor(protected readonly props: Props) {}

  get id(): string {
    return this.props.id
  }

  get createdAt(): Date {
    return this.props.createdAt
  }

  toProps(): Props {
    return structuredClone(this.props)
  }
}
