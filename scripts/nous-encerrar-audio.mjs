import 'reflect-metadata'
import { Test } from '@nestjs/testing'
import { BullRegistrar } from '@nestjs/bullmq'

// NOUS-030: encerra como substituídas as tarefas de áudio abertas. O cartão é arquivado pela sincronização existente
// (TrelloCardOutboxHandler manda closed: true para tarefa CANCELED); nada é excluído.
// Uso: node scripts/nous-encerrar-audio.mjs --dry-run | --apply (depois de npm run build).
// Sem workers neste processo: BullRegistrar simulado, outbox, relatórios, WhatsApp e Slack desligados.
// A entrega no Trello fica com o worker do outbox do servidor; o --dry-run seguinte mostra o resultado.
Object.assign(process.env, {
  WHATSAPP_ENABLED: 'false',
  SLACK_ENABLED: 'false',
  OUTBOX_WORKER_ENABLED: 'false',
  PROJECT_DAILY_ENABLED: 'false',
  PROJECT_WEEKLY_REPORT_ENABLED: 'false',
  PROJECT_BLOCKER_ALERTS_ENABLED: 'false',
  TRELLO_BACKLOG_ALERTS_ENABLED: 'false',
  OBSERVE_APP_KEY: '',
  OBSERVE_APP_SECRET: '',
})

const TARGET_CODES = ['NOUS-002', 'NOUS-003', 'NOUS-004', 'NOUS-005', 'NOUS-009', 'NOUS-010', 'NOUS-029']
const UNTOUCHED_CODE = 'NOUS-006'
const REASON = 'Substituída pela nova entrega de áudio (NOUS-030)'

const mode = process.argv.slice(2).join(' ')
if (!['--dry-run', '--apply'].includes(mode)) throw Error('Use --dry-run ou --apply')
const apply = mode === '--apply'

const { AppModule } = await import('../dist/app.module.js')
const { UnitOfWorkPort } = await import('../dist/shared/application/ports/unit-of-work.port.js')
const { ProjectRepositoryPort } = await import('../dist/modules/project-management/domain/ports/project.repository.port.js')
const { ProjectTaskRepositoryPort } = await import('../dist/modules/project-management/domain/ports/project-task.repository.port.js')
const { ProjectBoardPort } = await import('../dist/modules/project-management/domain/ports/project-board.port.js')
const { ProjectTaskTrackerService } = await import('../dist/modules/project-management/application/services/project-task-tracker.service.js')
const { ProjectTaskStatusEnum: Status } = await import('../dist/modules/project-management/domain/enums/project-task-status.enum.js')
const { TaskActivityTypeEnum } = await import('../dist/modules/project-management/domain/enums/task-activity-type.enum.js')
const { FindTaskByIdUseCase, TaskStatusEnum } = await import('../dist/modules/tasks/index.js')

const DIRECT_CANCEL = [Status.BACKLOG, Status.PLANNING, Status.AWAITING_APPROVAL, Status.TODO, Status.BLOCKED]
const VIA_BLOCKED = [Status.IN_DEVELOPMENT, Status.IN_REVIEW, Status.DOCUMENTATION]

class SafeError extends Error {}
const unique = (items, message) => {
  if (items.length !== 1) throw new SafeError(message)
  return items[0]
}

const app = await Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(BullRegistrar)
  .useValue({})
  .compile()
await app.init()
const get = (token) => app.get(token, { strict: false })
const unit = get(UnitOfWorkPort)
const projects = get(ProjectRepositoryPort)
const tasks = get(ProjectTaskRepositoryPort)
const board = get(ProjectBoardPort)
const tracker = get(ProjectTaskTrackerService)
const findExecution = get(FindTaskByIdUseCase)

async function findProject() {
  return unique(
    (await projects.findAllActive()).filter((project) => project.taskPrefix.toUpperCase() === 'NOUS'),
    'Projeto ativo NOUS ausente ou ambíguo',
  )
}

async function findTask(project, code) {
  const [found] = await tasks.findMany({ filter: { projectId: project.id, code } })
  const exact = found.filter((task) => task.code === code && task.projectId === project.id)
  if (exact.length > 1) return { error: 'código ambíguo' }
  if (!exact.length) return { error: 'não encontrada' }
  return { task: exact[0] }
}

// O cartão só vale se o nome trouxer o código exato entre colchetes; sem vínculo, exige um único cartão com o código.
function verifyCard(task, cards) {
  const tag = '[' + task.code + ']'
  const cardId = task.externalReferences.trello?.cardId
  const named = cards.filter((card) => card.name.includes(tag))
  if (cardId) {
    const linked = cards.filter((card) => card.id === cardId)
    if (linked.length !== 1) return { error: 'cartão vinculado não encontrado no quadro' }
    if (!linked[0].name.includes(tag)) return { error: 'cartão vinculado não traz ' + tag + ' no nome' }
    if (named.length > 1) return { error: 'mais de um cartão com ' + tag }
    return { card: linked[0] }
  }
  if (named.length > 1) return { error: 'mais de um cartão com ' + tag + ' e nenhum vínculo' }
  return { card: named[0] }
}

// Execução viva: a última execução vinculada ainda está na fila ou rodando. Sem como conferir, não encerra.
async function findLiveExecution(task) {
  const executionId = task.executionTaskIds.at(-1)
  if (!executionId) return { live: false }
  try {
    const execution = await findExecution.execute(executionId)
    return { live: [TaskStatusEnum.QUEUED, TaskStatusEnum.RUNNING].includes(execution.status) }
  } catch {
    return { error: 'não consegui conferir a execução vinculada' }
  }
}

const snapshot = (task) => ({
  status: task.status,
  version: task.version,
  updatedAt: task.updatedAt?.toISOString(),
  cardId: task.externalReferences.trello?.cardId ?? null,
})
const sameSnapshot = (a, b) => JSON.stringify(a) === JSON.stringify(b)

async function describe(project, cards) {
  for (const code of TARGET_CODES) {
    const { task, error } = await findTask(project, code)
    if (error) {
      console.log(code, '·', error)
      continue
    }
    const cardCheck = verifyCard(task, cards)
    const card = cardCheck.card
    const activity = await tracker.findLatestActivity(task)
    const sync = await tracker.findLatestCardSync(task)
    console.log(
      [
        code,
        task.title,
        'status=' + task.status,
        'raiz=' + task.isDemandRoot,
        'demanda=' + task.demandId,
        'cartão=' + (task.externalReferences.trello?.cardId ?? 'sem vínculo'),
        cardCheck.error ? 'conferência=' + cardCheck.error : card ? 'cartão closed=' + card.closed : 'nenhum cartão no quadro',
        'última atividade=' + (activity ? activity.summary : 'nenhuma'),
        'última sync=' + (sync ? sync.status + (sync.lastError ? ' (' + sync.lastError + ')' : '') : 'nenhuma'),
      ].join(' · '),
    )
  }
}

async function closeTask(project, code, cards) {
  const { task: found, error } = await findTask(project, code)
  if (error) return code + ': ' + error + '. Nada alterado.'
  if (found.isClosed) return code + ': já estava ' + found.status + '. Nada alterado.'
  const cardCheck = verifyCard(found, cards)
  if (cardCheck.error) return code + ': ' + cardCheck.error + '. Nada alterado.'
  return unit.run(async () => {
    // Relê dentro da transação, com a demanda travada, para decidir sobre o estado atual.
    const task = (await tasks.lockDemand(found.demandId)).find((demandTask) => demandTask.id === found.id)
    if (!task || task.code !== code || task.projectId !== project.id) return code + ': não encontrada na demanda. Nada alterado.'
    if (task.isClosed) return code + ': já estava ' + task.status + '. Nada alterado.'
    if (VIA_BLOCKED.includes(task.status)) {
      const execution = await findLiveExecution(task)
      if (execution.error) return code + ': ' + execution.error + '. Nada alterado.'
      if (execution.live) {
        if (!(await tracker.hasCancelRequest(task))) await tracker.requestCancel(task)
        return code + ': execução em andamento. Parada cooperativa pedida; encerrar depois que a etapa atual terminar.'
      }
      task.moveTo(Status.BLOCKED, REASON)
    } else if (!DIRECT_CANCEL.includes(task.status)) return code + ': status ' + task.status + ' sem caminho de encerramento. Nada alterado.'
    task.moveTo(Status.CANCELED)
    await tracker.saveAndSync(task)
    await tracker.recordActivity(task, TaskActivityTypeEnum.STATUS_CHANGED, 'project_manager', REASON)
    return code + ': encerrada como substituída. Arquivamento do cartão enfileirado.'
  })
}

async function run() {
  const project = await findProject()
  const boardId = project.integrations.trello?.boardId
  if (!board.isEnabled() || !boardId) throw new SafeError('Integração Trello desligada ou quadro do projeto não vinculado')
  const cards = await board.listCards(boardId)
  const untouched = await findTask(project, UNTOUCHED_CODE)
  if (untouched.error) throw new SafeError(UNTOUCHED_CODE + ': ' + untouched.error)
  const untouchedBefore = snapshot(untouched.task)
  console.log(UNTOUCHED_CODE, 'retrato', JSON.stringify(untouchedBefore))
  await describe(project, cards)
  if (!apply) return

  const others = async () =>
    (await tasks.findManyByProject(project.id))
      .filter((task) => !TARGET_CODES.includes(task.code))
      .map((task) => task.code + ':' + task.status + ':v' + task.version)
      .sort()
  const othersBefore = await others()
  console.log('--- aplicando')
  for (const code of TARGET_CODES) console.log(await closeTask(project, code, cards))
  const untouchedAfter = snapshot((await findTask(project, UNTOUCHED_CODE)).task)
  console.log(UNTOUCHED_CODE, sameSnapshot(untouchedBefore, untouchedAfter) ? 'intacta' : 'DIVERGENTE ' + JSON.stringify(untouchedAfter))
  const othersAfter = await others()
  const changed = othersAfter.filter((entry) => !othersBefore.includes(entry))
  console.log('Tarefas fora da lista alteradas:', changed.length ? changed.join(', ') : 'nenhuma')
  if (changed.length || !sameSnapshot(untouchedBefore, untouchedAfter)) process.exitCode = 1
}

try {
  await run()
} catch (error) {
  console.error(error instanceof SafeError ? error.message : 'Operação interrompida. ' + (error?.cause?.code ?? error?.name ?? 'Confira banco e Trello.'))
  process.exitCode = 1
} finally {
  await app.close()
}
