import type { MigrationInterface, QueryRunner } from 'typeorm'

export class MachineOperations2026122800000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'CREATE TABLE IF NOT EXISTS machine_operations (id uuid PRIMARY KEY, dedupe_key text NOT NULL, requester_id text, project_task_id uuid, execution_task_id uuid, requested_by text NOT NULL, reason text NOT NULL, commands jsonb NOT NULL, commands_hash text, status text NOT NULL, report text, created_at timestamptz NOT NULL, finished_at timestamptz)',
    )
    await runner.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_machine_operations_dedupe_key ON machine_operations(dedupe_key)')
    await runner.query('CREATE INDEX IF NOT EXISTS idx_machine_operations_project_task_id_commands_hash ON machine_operations(project_task_id, commands_hash)')
    await runner.query('CREATE INDEX IF NOT EXISTS idx_machine_operations_execution_task_id ON machine_operations(execution_task_id)')
    await runner.query('CREATE INDEX IF NOT EXISTS idx_machine_operations_requester_id_created_at ON machine_operations(requester_id, created_at)')
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE machine_operations')
  }
}
