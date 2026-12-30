import type { MigrationInterface, QueryRunner } from 'typeorm'

export class ArgosAdviceMemory2026123000001 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      "CREATE TABLE IF NOT EXISTS argos_advice_memory (id uuid PRIMARY KEY, project_id uuid NOT NULL, question_hash text NOT NULL, question text NOT NULL, answer text NOT NULL, evidence jsonb NOT NULL DEFAULT '[]', source text NOT NULL, created_at timestamptz NOT NULL)",
    )
    await runner.query(
      'CREATE INDEX IF NOT EXISTS idx_argos_advice_memory_project_id_question_hash_created_at ON argos_advice_memory(project_id, question_hash, created_at)',
    )
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE argos_advice_memory')
  }
}
