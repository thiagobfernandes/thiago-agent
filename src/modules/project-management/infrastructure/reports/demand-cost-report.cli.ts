import 'reflect-metadata'
import { DataSource } from 'typeorm'
import { createDatabaseConfiguration } from '../../../../shared/infrastructure/configuration/database.configuration.js'
import { DemandCostReport } from './demand-cost.report.js'
import { parseReportWindow } from './report-window.parser.js'

// Relatório somente leitura: a transação é READ ONLY e termina em rollback.
async function main(): Promise<unknown> {
  const reportWindow = parseReportWindow(process.argv.slice(2), new Date())
  const options = createDatabaseConfiguration()
  if (options.type !== 'postgres') throw new Error('PostgreSQL obrigatório')
  const dataSource = await new DataSource({ ...options, type: 'postgres', synchronize: false, migrationsRun: false, entities: [] }).initialize()
  const queryRunner = dataSource.createQueryRunner()
  try {
    await queryRunner.startTransaction()
    await queryRunner.query('SET TRANSACTION READ ONLY')
    return await new DemandCostReport({ query: (sql, parameters) => queryRunner.query(sql, parameters) }).build(reportWindow)
  } finally {
    if (queryRunner.isTransactionActive) await queryRunner.rollbackTransaction()
    await queryRunner.release()
    await dataSource.destroy()
  }
}

main().then(
  (demandCostReport) => process.stdout.write(JSON.stringify(demandCostReport, null, 2) + '\n'),
  (error: unknown) => {
    process.stderr.write((error instanceof Error ? error.message : 'Falha no relatório') + '\n')
    process.exitCode = 1
  },
)
