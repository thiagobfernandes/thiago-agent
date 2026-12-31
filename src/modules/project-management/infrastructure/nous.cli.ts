import { catalog } from './project-catalog.js'
import 'reflect-metadata'
import { ProjectCategoryEnum } from '../domain/enums/project-category.enum.js'
import { OperationalPolicy2026122000004 } from './persistence/migrations/2026122000004-OperationalPolicy.js'
import { TaskFailures2026122100000 } from './persistence/migrations/2026122100000-TaskFailures.js'
import { PlanRevisions2026122200000 } from './persistence/migrations/2026122200000-PlanRevisions.js'
import { DemandMessageActivities2026122200001 } from './persistence/migrations/2026122200001-DemandMessageActivities.js'
import { HumanDecisions2026122700000 } from './persistence/migrations/2026122700000-HumanDecisions.js'
import { ExecutionSignals2026122700001 } from './persistence/migrations/2026122700001-ExecutionSignals.js'
import { ArgosReviews2026122700002 } from './persistence/migrations/2026122700002-ArgosReviews.js'
import { MachineOperatorRole2026122700003 } from './persistence/migrations/2026122700003-MachineOperatorRole.js'
import { MachineOperations2026122800000 } from './persistence/migrations/2026122800000-MachineOperations.js'
import { BulkReaderRole2026123000000 } from './persistence/migrations/2026123000000-BulkReaderRole.js'
import { ArgosAdviceMemory2026123000001 } from './persistence/migrations/2026123000001-ArgosAdviceMemory.js'
import { DevSessions2026123100000 } from './persistence/migrations/2026123100000-DevSessions.js'
import { PlanRevisionOrmEntity } from './persistence/plan-revision.orm-entity.js'
import { TrackProjectWorkflow2026122000003 } from './persistence/migrations/2026122000003-TrackProjectWorkflow.js'
import { AddProjectTaskDue2026122000002 } from './persistence/migrations/2026122000002-AddProjectTaskDue.js'
import { readFile } from 'node:fs/promises'
import { DataSource } from 'typeorm'
import { createDatabaseConfiguration } from '../../../shared/infrastructure/configuration/database.configuration.js'
import { TransactionalManager } from '../../../shared/infrastructure/database/transactions/transactional-manager.js'
import { TypeormUnitOfWork } from '../../../shared/infrastructure/database/transactions/typeorm-unit-of-work.js'
import { OutboxMessageEntity } from '../../../shared/outbox/index.js'
import { OutboxMessageOrmEntity } from '../../../shared/outbox/infrastructure/outbox-message.orm-entity.js'
import { OutboxTypeormRepository } from '../../../shared/outbox/infrastructure/outbox.typeorm.repository.js'
import { SlackChannelAdapter, SlackWebApiClient, ProvisionAgentChannelsUseCase } from '../../agent-communication/index.js'
import { ProvisionBoardsService } from '../application/services/provision-boards.service.js'
import { TRELLO_CARD_SYNC_OPERATION } from '../application/services/project-task-tracker.service.js'
import { ProjectEntity } from '../domain/entities/project.entity.js'
import { ProjectIntegrationTargetEnum } from '../domain/enums/project-integration-target.enum.js'
import { ProjectTaskStatusEnum } from '../domain/enums/project-task-status.enum.js'
import { InMemoryProjectBoardAdapter } from './trello/in-memory-project-board.adapter.js'
import { TrelloBoardAdapter, TrelloIntegrationError } from './trello/trello-board.adapter.js'
import { ProjectOrmEntity } from './persistence/project.orm-entity.js'
import { ProjectTaskOrmEntity } from './persistence/project-task.orm-entity.js'
import { ProjectTypeormRepository } from './persistence/project.typeorm.repository.js'
import { ProjectTaskTypeormRepository } from './persistence/project-task.typeorm.repository.js'
import { CreateProjectManagement2026122000000 } from './persistence/migrations/2026122000000-CreateProjectManagement.js'
import { CreateDelivery2026122000001 } from './persistence/migrations/2026122000001-CreateDelivery.js'

const PROJECT_OPTION = '--project='

async function main() {
  const [command, ...rawArgs] = process.argv.slice(2)
  // --project=<slug>: sem ele, o comando vale para todos os projetos ativos.
  const projectSlug = ['trello:setup', 'trello:sync'].includes(command)
    ? rawArgs.find((arg) => arg.startsWith(PROJECT_OPTION))?.slice(PROJECT_OPTION.length)
    : undefined
  const args = projectSlug ? rawArgs.filter((arg) => !arg.startsWith(PROJECT_OPTION)) : rawArgs
  const dryRun = args.includes('--dry-run')
  const offline = command === 'trello:setup' && dryRun && args.includes('--offline') && args.length === 2
  if (offline || command === 'trello:bootstrap') {
    if (!offline && args.length && (args.length !== 1 || !dryRun)) throw new Error('Argumentos inválidos')
    const source = 'projects.example.json'
    const definitions = catalog.parse(JSON.parse(await readFile(source, 'utf8')))
    const projects = definitions.map((definition) => ProjectEntity.create(definition)).filter((project) => project.isActive)
    const board = offline ? new InMemoryProjectBoardAdapter() : new TrelloBoardAdapter()
    const provision = new ProvisionBoardsService(board, {
      findAllActive: async () => projects,
      save: async (project) => {
        // O cadastro provisório vive só nesta execução. O setup normal vincula os IDs no PostgreSQL.
        if (dryRun || !projects.includes(project)) throw new Error('Alteração fora do catálogo')
        return project
      },
    })
    const preview = await provision.execute(true)
    if (dryRun) return { offline, source, steps: offline ? preview : preview.filter((step) => step.resource !== 'link') }
    await provision.execute(false)
    const verification = await provision.execute(true)
    if (verification.some((step) => step.action !== 'reuse')) throw new Error('Estrutura incompleta. Rode novamente o bootstrap para reconciliar.')
    return {
      source,
      boards: projects.map((project) => ({ name: project.name, boardId: project.integrations.trello?.boardId })),
      verified: verification.filter((step) => step.resource !== 'link').length,
      databaseLinked: false,
    }
  }
  if (
    ![
      'projects:import',
      'trello:inspect',
      'trello:webhooks',
      'trello:setup',
      'trello:sync',
      'slack:inspect',
      'slack:setup',
      'slack:test',
      'db:migrate',
      'db:inspect',
    ].includes(command) ||
    (command === 'projects:import'
      ? args.length > 1
      : args.length > 0 && ((!command.endsWith(':setup') && command !== 'trello:webhooks') || args.length !== 1 || !dryRun))
  )
    throw new Error('Argumentos inválidos')
  const trello = command.startsWith('trello:') ? new TrelloBoardAdapter() : undefined
  const slack = command.startsWith('slack:') ? new SlackChannelAdapter(new SlackWebApiClient()) : undefined
  if (trello && !trello.isEnabled()) throw new Error('Trello desabilitado')
  if (slack && !slack.isEnabled()) throw new Error('Slack desabilitado')
  if (slack) {
    const identity = await slack.identify()
    if (command === 'slack:test') return identity
    if (command === 'slack:inspect') return { identity, channels: await slack.listChannels() }
  }
  if (command === 'trello:inspect' && trello) {
    const workspace = trello.findWorkspaceId()
    return { workspaces: await trello.listWorkspaces(), boards: workspace ? await trello.listBoards(workspace) : await trello.listMemberBoards() }
  }
  const options = createDatabaseConfiguration()
  if (options.type !== 'postgres') throw new Error('PostgreSQL obrigatório')
  const db = new DataSource({
    ...options,
    type: 'postgres',
    synchronize: false,
    entities: [ProjectOrmEntity, ProjectTaskOrmEntity, OutboxMessageOrmEntity, PlanRevisionOrmEntity],
    migrations: [
      CreateProjectManagement2026122000000,
      CreateDelivery2026122000001,
      AddProjectTaskDue2026122000002,
      TrackProjectWorkflow2026122000003,
      OperationalPolicy2026122000004,
      TaskFailures2026122100000,
      PlanRevisions2026122200000,
      DemandMessageActivities2026122200001,
      HumanDecisions2026122700000,
      ExecutionSignals2026122700001,
      ArgosReviews2026122700002,
      MachineOperatorRole2026122700003,
      MachineOperations2026122800000,
      BulkReaderRole2026123000000,
      ArgosAdviceMemory2026123000001,
      DevSessions2026123100000,
    ],
  })
  try {
    await db.initialize()
  } catch (error) {
    const code = error instanceof Error && 'code' in error ? String(error.code) : ''
    if (['EPERM', 'ECONNREFUSED', 'EAI_AGAIN', 'ENOTFOUND', 'ETIMEDOUT', '28P01'].includes(code))
      throw new Error('Falha de conexão com o PostgreSQL (' + code + ').')
    throw error
  }
  const runner = db.createQueryRunner()
  try {
    await runner.connect()
    if (command === 'db:inspect') {
      const tables = [
        'tasks',
        'agent_executions',
        'projects',
        'project_task_counters',
        'project_tasks',
        'workflow_steps',
        'task_activities',
        'integration_events',
        'integration_outbox',
        'agent_messages',
        'agent_conversations',
      ]
      const present = (await runner.query(
        'SELECT table_name FROM information_schema.tables WHERE table_schema=current_schema() AND table_name=ANY($1::text[])',
        [tables],
      )) as { table_name: string }[]
      const found = new Set(present.map((row) => row.table_name))
      const migrations = (await runner.hasTable('migrations')) ? await runner.query('SELECT name FROM migrations ORDER BY timestamp') : []
      return {
        synchronize: options.synchronize,
        missing: tables.filter((name) => !found.has(name)),
        existing: [...found],
        migrations,
        workflow: {
          scope: found.has('project_tasks') && (await runner.hasColumn('project_tasks', 'operation')),
          conversations: (await runner.hasTable('conversations')) && (await runner.hasColumn('conversations', 'pending_project')),
          transitions: found.has('task_activities') && (await runner.hasColumn('task_activities', 'task_version')),
          messages: found.has('agent_messages') && (await runner.hasColumn('agent_messages', 'internal_content')),
        },
        dueAt: found.has('project_tasks') && (await runner.hasColumn('project_tasks', 'due_at')),
        projects: found.has('projects')
          ? await runner.query("SELECT slug, workspace_path IS NOT NULL AS workspace, integrations->'trello'->>'boardId' AS board FROM projects ORDER BY slug")
          : [],
      }
    }
    if (!dryRun) await runner.query("SELECT pg_advisory_lock(hashtext('nous-project-setup'))")
    if (command === 'db:migrate') {
      if (options.synchronize) throw new Error('DB_SYNCHRONIZE está ativo. Confira npm run db:inspect e o histórico antes de migrar.')
      if (
        (await runner.hasTable('projects')) &&
        (!(await runner.hasTable('migrations')) || !(await runner.query("SELECT 1 FROM migrations WHERE name='CreateProjectManagement2026122000000'")).length)
      )
        throw new Error('Tabela projects já existe sem migration registrada. Confira npm run db:inspect antes de migrar.')
      return (await db.runMigrations()).map((m) => m.name)
    }
    const manager = new TransactionalManager(db)
    const projects = new ProjectTypeormRepository(manager)
    const unit = new TypeormUnitOfWork(db)
    if (command === 'projects:import') {
      const definitions = catalog.parse(JSON.parse(await readFile(args[0] ?? 'projects.example.json', 'utf8')))
      return await unit.run(async () => {
        for (const definition of definitions) {
          const project = await projects.findOneBySlug(definition.slug)
          if (project && project.taskPrefix !== definition.taskPrefix) throw new Error('Prefixo já definido')
          if (project && !args[0]) continue
          if (project) project.redefine(definition)
          await projects.save(project ?? ProjectEntity.create(definition))
        }
        return definitions.map((d) => d.slug)
      })
    }
    const active = (await projects.findAllActive()).filter((project) => !projectSlug || project.slug === projectSlug)
    if (projectSlug && !active.length) throw new Error('Projeto não encontrado ou inativo: ' + projectSlug)
    if (trello && command === 'trello:setup')
      return await new ProvisionBoardsService(trello, { findAllActive: async () => active, save: (project) => projects.save(project) }).execute(dryRun)
    if (trello && command === 'trello:webhooks') {
      const result = []
      for (const project of active) if (project.integrations.trello) result.push(await trello.ensureWebhook(project.integrations.trello.boardId, dryRun))
      return result
    }
    if (slack) {
      const steps = await new ProvisionAgentChannelsUseCase(slack).execute({
        dryRun,
        projects: active.map((p) => ({ slug: p.slug, isProfessional: p.category === ProjectCategoryEnum.PROFESSIONAL })),
      })
      if (!dryRun)
        for (const project of active) {
          const channel = steps.find((step) => step.projectSlug === project.slug)?.channelId
          if (!channel || (project.integrations.slack && project.integrations.slack.channelId !== channel)) throw new Error('Vínculo Slack divergente')
          project.linkSlackChannel(channel)
          await projects.save(project)
        }
      return steps
    }
    const tasks = new ProjectTaskTypeormRepository(manager)
    const outbox = new OutboxTypeormRepository(manager)
    let queued = 0
    const runId = crypto.randomUUID()
    for (const project of active) {
      if (!project.integrations.trello) continue
      for (const task of await tasks.findManyByProject(project.id)) {
        if (
          [ProjectTaskStatusEnum.AWAITING_APPROVAL, ProjectTaskStatusEnum.BACKLOG, ProjectTaskStatusEnum.PLANNING].includes(task.status) ||
          (!task.executionTaskIds.length && task.status === ProjectTaskStatusEnum.CANCELED)
        )
          continue
        await outbox.enqueue(
          OutboxMessageEntity.create({
            target: ProjectIntegrationTargetEnum.TRELLO,
            operation: TRELLO_CARD_SYNC_OPERATION,
            idempotencyKey: `reconcile:${runId}:${task.id}:v${task.version}`,
            payload: { projectTaskId: task.id },
          }),
        )
        queued++
      }
    }
    return { queued }
  } finally {
    await runner.release()
    await db.destroy()
  }
}

main()
  .then((result) => console.log(JSON.stringify(result, null, 2)))
  .catch((error: unknown) => {
    const reason =
      error instanceof TrelloIntegrationError || (error instanceof Error && error.constructor === Error)
        ? error.message
        : 'Confira configuração, credenciais, arquivo de projetos e migrations.'
    console.error('Operação interrompida.', reason)
    process.exitCode = 1
  })
