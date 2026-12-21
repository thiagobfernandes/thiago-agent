import { ValueTransformer } from 'typeorm'

/** Colunas `numeric` do Postgres voltam como string no driver `pg`: converte para number. */
export const NumericColumnTransformer: ValueTransformer = {
  to: (value: number | null | undefined) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
}
