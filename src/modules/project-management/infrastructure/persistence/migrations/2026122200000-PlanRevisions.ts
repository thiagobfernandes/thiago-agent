import type { MigrationInterface, QueryRunner } from 'typeorm'

// Só cria a tabela: planos e aprovações antigos não ganham revisão inventada (sem vínculo, a conversa segue como antes).
export class PlanRevisions2026122200000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      "CREATE TABLE IF NOT EXISTS plan_revisions (id uuid PRIMARY KEY, demand_id uuid NOT NULL, project_id uuid NOT NULL, requester_id text NOT NULL, revision int NOT NULL, author text NOT NULL, reason text NOT NULL, operation text NOT NULL, repositories jsonb NOT NULL DEFAULT '[]', acceptance_criteria jsonb NOT NULL DEFAULT '[]', plan_text text NOT NULL, details jsonb, supersedes_demand_id uuid, shown_at timestamptz NOT NULL, approved_at timestamptz, approval_event_id text, approval_method text)",
    )
    await runner.query('CREATE UNIQUE INDEX IF NOT EXISTS idx_plan_revisions_demand_id_revision ON plan_revisions(demand_id, revision)')
    await runner.query('CREATE INDEX IF NOT EXISTS idx_plan_revisions_requester_id_shown_at ON plan_revisions(requester_id, shown_at)')
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE plan_revisions')
  }
}
