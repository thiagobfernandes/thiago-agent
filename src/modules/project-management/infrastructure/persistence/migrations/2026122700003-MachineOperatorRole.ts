import type { MigrationInterface, QueryRunner } from 'typeorm'

export class MachineOperatorRole2026122700003 implements MigrationInterface {
  async up(runner: QueryRunner) {
    for (const typeName of ['agent_role_enum', 'agent_executions_agent_role_enum']) {
      const [existing] = await runner.query('SELECT to_regtype($1) AS type', [typeName])
      if (existing?.type) await runner.query(`ALTER TYPE ${typeName} ADD VALUE IF NOT EXISTS 'machine_operator'`)
    }
  }

  // O valor do enum fica: o Postgres não remove valor de enum sem recriar o tipo.
  async down() {}
}
