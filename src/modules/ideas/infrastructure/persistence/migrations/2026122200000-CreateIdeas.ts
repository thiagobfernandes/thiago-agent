import type { MigrationInterface, QueryRunner } from 'typeorm'

export class CreateIdeas2026122200000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'CREATE TABLE IF NOT EXISTS ideas (id uuid PRIMARY KEY, requester_id text NOT NULL, number int NOT NULL, title text NOT NULL, summary text NOT NULL, content text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), CONSTRAINT uq_ideas_requester_id_number UNIQUE (requester_id, number))',
    )
    await runner.query('CREATE INDEX IF NOT EXISTS idx_ideas_requester_id_created_at ON ideas(requester_id, created_at)')
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE ideas')
  }
}
