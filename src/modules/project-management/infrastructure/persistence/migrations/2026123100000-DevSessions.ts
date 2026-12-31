import type { MigrationInterface, QueryRunner } from 'typeorm'

export class DevSessions2026123100000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'CREATE TABLE IF NOT EXISTS dev_sessions (id uuid PRIMARY KEY, owner_id text NOT NULL, project_slug text NOT NULL, project_name text NOT NULL, account text NOT NULL, workspace_path text NOT NULL, branch text, claude_session_id text, status text NOT NULL, running boolean NOT NULL, handled_message_ids jsonb NOT NULL, created_at timestamptz NOT NULL, updated_at timestamptz NOT NULL)',
    )
    await runner.query('CREATE INDEX IF NOT EXISTS idx_dev_sessions_owner_id_updated_at ON dev_sessions(owner_id, updated_at)')
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE dev_sessions')
  }
}
