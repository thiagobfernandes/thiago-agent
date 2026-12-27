import type { MigrationInterface, QueryRunner } from 'typeorm'

// Só cria a tabela: perguntas feitas antes dela não ganham registro inventado.
export class HumanDecisions2026122700000 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      "CREATE TABLE IF NOT EXISTS human_decisions (id uuid PRIMARY KEY, project_id uuid NOT NULL, project_task_id uuid NOT NULL, execution_task_id uuid NOT NULL, account text NOT NULL, requester_id text, question_version int NOT NULL, question text NOT NULL, options jsonb NOT NULL DEFAULT '[]', status text NOT NULL, created_at timestamptz NOT NULL, sent_at timestamptz, answered_at timestamptz, answered_by text, response_message_id text, response text, resumed_execution_task_id uuid, resumed_at timestamptz)",
    )
    await runner.query(
      'CREATE UNIQUE INDEX IF NOT EXISTS idx_human_decisions_project_task_id_question_version ON human_decisions(project_task_id, question_version)',
    )
    await runner.query('CREATE INDEX IF NOT EXISTS idx_human_decisions_status_created_at ON human_decisions(status, created_at)')
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE human_decisions')
  }
}
