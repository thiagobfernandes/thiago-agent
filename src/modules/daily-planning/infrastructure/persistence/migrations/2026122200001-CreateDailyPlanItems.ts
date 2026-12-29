import type { MigrationInterface, QueryRunner } from 'typeorm'

export class CreateDailyPlanItems2026122200001 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query(
      'CREATE TABLE IF NOT EXISTS daily_plan_items (id uuid PRIMARY KEY, requester_id text NOT NULL, plan_date varchar(10) NOT NULL, text text NOT NULL, position int NOT NULL, status varchar(16) NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())',
    )
    await runner.query('CREATE INDEX IF NOT EXISTS idx_daily_plan_items_requester_id_plan_date ON daily_plan_items(requester_id, plan_date)')
  }

  async down(runner: QueryRunner) {
    await runner.query('DROP TABLE daily_plan_items')
  }
}
