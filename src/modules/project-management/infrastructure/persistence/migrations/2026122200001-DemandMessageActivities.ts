import type { MigrationInterface, QueryRunner } from 'typeorm'

// Atividades das mensagens sobre uma demanda (RM-007): nota, ajuste pedido durante a execução e repositório retirado.
export class DemandMessageActivities2026122200001 implements MigrationInterface {
  // Dentro de transação só a partir do Postgres 12 (o valor novo não pode ser usado na mesma transação, e aqui não é).
  async up(runner: QueryRunner) {
    for (const value of ['note_added', 'change_requested', 'restriction_added'])
      await runner.query(`ALTER TYPE task_activity_type_enum ADD VALUE IF NOT EXISTS '${value}'`)
  }

  // Postgres não remove valor de enum; as linhas antigas continuam válidas.
  async down() {}
}
