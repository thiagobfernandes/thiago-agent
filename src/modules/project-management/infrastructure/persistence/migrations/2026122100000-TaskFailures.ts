import type { MigrationInterface, QueryRunner } from 'typeorm'

export class TaskFailures2026122100000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'CREATE TABLE IF NOT EXISTS task_failures (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), task_id uuid NOT NULL, node_key text, kind text NOT NULL, action text NOT NULL, message text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz)',
    )
    await runner.query('CREATE INDEX IF NOT EXISTS idx_task_failures_task_id_resolved_at ON task_failures(task_id, resolved_at)')
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE task_failures')
  }
}
