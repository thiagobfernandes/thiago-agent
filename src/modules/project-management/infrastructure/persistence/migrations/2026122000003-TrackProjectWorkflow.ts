import type { MigrationInterface, QueryRunner } from 'typeorm'

export class TrackProjectWorkflow2026122000003 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('ALTER TABLE conversations ADD COLUMN IF NOT EXISTS pending_project jsonb')
    await runner.query('ALTER TABLE task_activities ADD COLUMN IF NOT EXISTS task_version integer')
    await runner.query('ALTER TABLE agent_messages ADD COLUMN IF NOT EXISTS internal_content text')
  }

  async down(runner: QueryRunner) {
    await runner.query('ALTER TABLE agent_messages DROP COLUMN internal_content')
    await runner.query('ALTER TABLE task_activities DROP COLUMN task_version')
    await runner.query('ALTER TABLE conversations DROP COLUMN pending_project')
  }
}
