import type { MigrationInterface, QueryRunner } from 'typeorm'

export class ArgosReviews2026122700002 implements MigrationInterface {
  // ADD VALUE não pode ser usado na mesma transação em que é criado; aqui ele só é criado.
  async up(runner: QueryRunner) {
    for (const typeName of ['agent_role_enum', 'agent_executions_agent_role_enum']) {
      const [existing] = await runner.query('SELECT to_regtype($1) AS type', [typeName])
      if (existing?.type) await runner.query(`ALTER TYPE ${typeName} ADD VALUE IF NOT EXISTS 'argos'`)
    }
    await runner.query(
      'CREATE TABLE IF NOT EXISTS argos_reviews (id uuid PRIMARY KEY, dedupe_key text NOT NULL, subject_kind text NOT NULL, subject_id text NOT NULL, budget_key text NOT NULL, task_code text, mode text NOT NULL, provider text NOT NULL, review_round int NOT NULL, verdict text NOT NULL, recommended_action text NOT NULL, goal_satisfied boolean NOT NULL, requires_human_decision boolean NOT NULL, confidence real NOT NULL, findings jsonb NOT NULL, reason_summary text NOT NULL, agent_execution_id uuid, cost_usd numeric(12,6), duration_ms int NOT NULL, created_at timestamptz NOT NULL)',
    )
    await runner.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_argos_reviews_dedupe_key ON argos_reviews(dedupe_key)')
    await runner.query('CREATE INDEX IF NOT EXISTS idx_argos_reviews_budget_key_created_at ON argos_reviews(budget_key, created_at)')
    await runner.query('CREATE INDEX IF NOT EXISTS idx_argos_reviews_created_at ON argos_reviews(created_at)')
  }

  // O valor do enum fica: o Postgres não remove valor de enum sem recriar o tipo.
  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE argos_reviews')
  }
}
