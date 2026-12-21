import type { MigrationInterface, QueryRunner } from 'typeorm'

export class AddProjectTaskDue2026122000002 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE project_tasks ADD COLUMN IF NOT EXISTS due_at timestamptz')
  }
  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE project_tasks DROP COLUMN due_at')
  }
}
