import type { MigrationInterface, QueryRunner } from 'typeorm'

export class OperationalPolicy2026122000004 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE project_tasks ADD COLUMN IF NOT EXISTS operation jsonb')
    await runner.query(
      'CREATE TABLE IF NOT EXISTS workflow_steps (task_id uuid NOT NULL, node_key text NOT NULL, result jsonb, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(task_id,node_key))',
    )
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE workflow_steps')
    await runner.query('ALTER TABLE project_tasks DROP COLUMN operation')
  }
}
