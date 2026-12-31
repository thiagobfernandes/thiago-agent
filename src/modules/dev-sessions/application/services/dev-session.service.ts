import { randomUUID } from 'node:crypto'
import { Injectable, Logger } from '@nestjs/common'
import { DevSessionRuntimePort } from '../../../../shared/agent-kit/application/ports/dev-session-runtime.port.js'
import type {
  DevPermissionAnswerType,
  DevPermissionRequestType,
  DevQuestionType,
  DevTurnResultType,
} from '../../../../shared/agent-kit/application/ports/dev-session-runtime.port.js'
import { DevTurnOutcomeEnum } from '../../../../shared/agent-kit/domain/dev-turn-outcome.enum.js'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { ProjectRepositoryPort } from '../../../project-management/index.js'
import type { ProjectEntity } from '../../../project-management/index.js'
import { DevSessionCommandEnum } from '../../domain/enums/dev-session-command.enum.js'
import { DevSessionStatusEnum } from '../../domain/enums/dev-session-status.enum.js'
import { DevSessionRepositoryPort } from '../../domain/ports/dev-session.repository.port.js'
import { DevWorkspacePort } from '../../domain/ports/dev-workspace.port.js'
import type { DevSessionType } from '../../domain/types/dev-session.type.js'
import { DevSessionsEnvironmentSchema } from '../../infrastructure/dev-sessions-environment.schema.js'
import { interpretPermissionAnswer, interpretQuestionAnswer } from './dev-session-answer.interpreter.js'
import { isForAssistant, parseDevSessionCommand } from './dev-session-command.parser.js'
import type { DevSessionCommandType } from './dev-session-command.parser.js'
import * as messages from './dev-session-message.builder.js'
import { DevSessionRun } from './dev-session.run.js'

const MAX_HANDLED_MESSAGES = 50
const SESSION_CODE_LENGTH = 8
const PROGRESS_INTERVAL_MS = 3 * 60_000
// A conexão do WhatsApp cai e volta: a resposta de uma rodada longa não pode se perder por isso.
const SEND_RETRY_DELAYS_MS = [2_000, 10_000, 30_000, 60_000]
const INTERRUPTED_MESSAGE = 'A rodada foi interrompida pelo dono.'

export type DevSessionMessageType = {
  messageId: string
  ownerId: string
  text: string
  quotedText?: string
  reply: (text: string) => Promise<void>
}

type ReplyType = DevSessionMessageType['reply']

// Conversa direta do dono com o Claude num projeto. A rodada corre em segundo plano: a resposta dele a uma pergunta chega como
// outra mensagem, e não pode ficar presa atrás da rodada que está esperando por ela.
@Injectable()
export class DevSessionService {
  private readonly logger = new Logger(DevSessionService.name)
  private readonly environment = createEnvironment(DevSessionsEnvironmentSchema)
  private readonly runs = new Map<string, DevSessionRun>()
  private lastHandling: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly devSessionRepository: DevSessionRepositoryPort,
    private readonly devWorkspace: DevWorkspacePort,
    private readonly devSessionRuntime: DevSessionRuntimePort,
    private readonly projectRepository: ProjectRepositoryPort,
  ) {}

  // true quando a mensagem era da sessão; false devolve a mensagem ao James. Uma por vez: duas juntas abririam duas rodadas.
  async handle(devSessionMessage: DevSessionMessageType): Promise<boolean> {
    if (!this.environment.AGENT_DEV_SESSIONS_ENABLED) return false
    const handling = this.lastHandling.then(() => this.handleMessage(devSessionMessage))
    this.lastHandling = handling.catch(() => undefined)
    return handling
  }

  private async handleMessage(devSessionMessage: DevSessionMessageType): Promise<boolean> {
    const { messageId, ownerId, text, quotedText, reply } = devSessionMessage
    const devSession = await this.devSessionRepository.findLatest(ownerId)
    if (devSession?.handledMessageIds.includes(messageId)) return true
    if (isForAssistant(text, quotedText)) return false
    const isOpen = devSession?.status === DevSessionStatusEnum.OPEN
    const command = parseDevSessionCommand(text)
    if (command?.kind === DevSessionCommandEnum.OPEN) return this.open(devSessionMessage, command, isOpen ? devSession : undefined)
    if (command?.kind === DevSessionCommandEnum.RESUME) return this.resume(devSessionMessage, command, isOpen ? devSession : undefined)
    if (!devSession || !isOpen) return this.answerWithoutSession(command, reply)
    await this.recordHandled(devSession, messageId)
    if (command?.kind === DevSessionCommandEnum.CLOSE) return this.close(devSession, reply)
    if (command?.kind === DevSessionCommandEnum.STATUS) return this.reportStatus(devSession, reply)
    return this.talk(devSession, command, devSessionMessage)
  }

  // "para" sozinho é conversa comum quando não há sessão.
  private async answerWithoutSession(command: DevSessionCommandType | undefined, reply: ReplyType): Promise<boolean> {
    if (command?.kind !== DevSessionCommandEnum.CLOSE && command?.kind !== DevSessionCommandEnum.STATUS) return false
    await this.send(reply, messages.NO_OPEN_SESSION_REPLY)
    return true
  }

  private async open({ messageId, ownerId, reply }: DevSessionMessageType, command: DevSessionCommandType, current?: DevSessionType): Promise<boolean> {
    const projectEntities = await this.projectRepository.findAllActive()
    const projectEntity = findProject(projectEntities, command.project ?? '')
    if (!projectEntity) {
      const slugs = projectEntities.map((candidate) => candidate.slug)
      return this.sendHandled(reply, messages.buildUnknownProjectReply(command.project ?? '', slugs))
    }
    if (current?.projectSlug === projectEntity.slug) {
      await this.recordHandled(current, messageId)
      await this.send(reply, messages.buildAlreadyOpenReply(current))
      return this.startWhenAsked(current, command.instruction, reply)
    }
    if (current && this.runs.has(current.id)) return this.sendHandled(reply, messages.RUNNING_ELSEWHERE_REPLY)
    const problem = await this.findProjectProblem(projectEntity)
    if (problem) return this.sendHandled(reply, messages.buildUnavailableProjectReply(projectEntity.name, problem))
    const devSession = await this.createSession(projectEntity, ownerId, messageId, reply)
    if (!devSession) return true
    if (current) await this.devSessionRepository.update(current.id, { status: DevSessionStatusEnum.CLOSED })
    return this.startWhenAsked(devSession, command.instruction, reply)
  }

  private async findProjectProblem(projectEntity: ProjectEntity): Promise<string | undefined> {
    if (!projectEntity.workspacePath || !(await this.devWorkspace.exists(projectEntity.workspacePath))) return 'a pasta do projeto não existe nesta máquina'
    return this.devSessionRuntime.findAccountProblem(projectEntity.account)
  }

  private async createSession(projectEntity: ProjectEntity, ownerId: string, messageId: string, reply: ReplyType): Promise<DevSessionType | undefined> {
    const id = randomUUID()
    try {
      const devWorkspace = await this.devWorkspace.prepare(projectEntity.workspacePath as string, id.slice(0, SESSION_CODE_LENGTH))
      const now = new Date()
      const devSession: DevSessionType = {
        id,
        ownerId,
        projectSlug: projectEntity.slug,
        projectName: projectEntity.name,
        account: projectEntity.account,
        workspacePath: devWorkspace.path,
        branch: devWorkspace.branch,
        status: DevSessionStatusEnum.OPEN,
        running: false,
        handledMessageIds: [messageId],
        createdAt: now,
        updatedAt: now,
      }
      await this.devSessionRepository.create(devSession)
      this.logger.log({ event: LogEventEnum.DEV_SESSION_OPENED, devSessionId: id, projectSlug: projectEntity.slug })
      await this.send(reply, messages.buildOpenedReply(devSession, devWorkspace))
      return devSession
    } catch (error) {
      this.logger.error({ event: LogEventEnum.DEV_SESSION_OPEN_FAILED, projectSlug: projectEntity.slug, error })
      await this.send(reply, messages.OPEN_FAILED_REPLY)
      return undefined
    }
  }

  private async resume({ messageId, ownerId, reply }: DevSessionMessageType, command: DevSessionCommandType, current?: DevSessionType): Promise<boolean> {
    const devSession = await this.findSessionToResume(ownerId, command.project)
    if (!devSession || !(await this.devWorkspace.exists(devSession.workspacePath))) return this.sendHandled(reply, messages.NO_SESSION_TO_RESUME_REPLY)
    if (current && current.id !== devSession.id) {
      if (this.runs.has(current.id)) return this.sendHandled(reply, messages.RUNNING_ELSEWHERE_REPLY)
      await this.devSessionRepository.update(current.id, { status: DevSessionStatusEnum.CLOSED })
    }
    await this.recordHandled(devSession, messageId)
    await this.devSessionRepository.update(devSession.id, { status: DevSessionStatusEnum.OPEN })
    await this.send(reply, messages.buildResumedReply(devSession))
    return this.startWhenAsked(devSession, command.instruction, reply)
  }

  private async findSessionToResume(ownerId: string, project?: string): Promise<DevSessionType | undefined> {
    if (!project) return this.devSessionRepository.findLatest(ownerId)
    const projectEntity = findProject(await this.projectRepository.findAllActive(), project)
    return projectEntity && this.devSessionRepository.findLatest(ownerId, projectEntity.slug)
  }

  private async close(devSession: DevSessionType, reply: ReplyType): Promise<boolean> {
    this.runs.get(devSession.id)?.interrupt()
    await this.devSessionRepository.update(devSession.id, { status: DevSessionStatusEnum.CLOSED })
    const uncommittedFiles = await this.devWorkspace.countUncommittedFiles(devSession.workspacePath)
    return this.sendHandled(reply, messages.buildClosedReply(devSession, uncommittedFiles))
  }

  private async reportStatus(devSession: DevSessionType, reply: ReplyType): Promise<boolean> {
    const run = this.runs.get(devSession.id)
    return this.sendHandled(reply, messages.buildStatusReply(devSession, run && { ...pickActivity(run), waiting: run.isWaitingOwner }))
  }

  private async talk(devSession: DevSessionType, command: DevSessionCommandType | undefined, { text, reply }: DevSessionMessageType): Promise<boolean> {
    const run = this.runs.get(devSession.id)
    if (command?.kind === DevSessionCommandEnum.STOP) {
      run?.interrupt()
      return this.sendHandled(reply, run ? messages.STOPPING_REPLY : messages.NOTHING_RUNNING_REPLY)
    }
    return this.startWhenAsked(devSession, text, reply)
  }

  private async startWhenAsked(devSession: DevSessionType, text: string | undefined, reply: ReplyType): Promise<boolean> {
    if (!text) return true
    const run = this.runs.get(devSession.id)
    if (run?.isWaitingOwner) {
      run.answer(text)
      return true
    }
    if (run) {
      run.enqueue(text)
      return this.sendHandled(reply, messages.QUEUED_REPLY)
    }
    if (devSession.running) await this.send(reply, messages.RESTARTED_NOTICE)
    void this.runInBackground(devSession, (devSession.running ? messages.RESTARTED_PROMPT_NOTE : '') + text, reply)
    return true
  }

  private async runInBackground(devSession: DevSessionType, firstPrompt: string, reply: ReplyType): Promise<void> {
    let prompt: string | undefined = firstPrompt
    let { claudeSessionId } = devSession
    while (prompt) {
      const run = new DevSessionRun()
      this.runs.set(devSession.id, run)
      const devTurnResult = await this.runTurn({ ...devSession, claudeSessionId }, run, prompt, reply, (sessionId) => (claudeSessionId = sessionId))
      await this.send(reply, messages.buildTurnResultText(devTurnResult, run.discardedMessages))
      // Sem await entre ler a fila e soltar a vez: mensagem que chegasse nesse meio ficaria numa fila que ninguém lê.
      const queuedTexts = run.takeQueued()
      prompt = queuedTexts.length ? queuedTexts.join('\n\n') : undefined
      if (!prompt) this.runs.delete(devSession.id)
    }
  }

  private async runTurn(
    devSession: DevSessionType,
    run: DevSessionRun,
    prompt: string,
    reply: ReplyType,
    rememberSession: (sessionId: string) => void,
  ): Promise<DevTurnResultType> {
    const progressTimer = setInterval(() => void this.sendProgress(run, reply), PROGRESS_INTERVAL_MS)
    try {
      await this.devSessionRepository.update(devSession.id, { running: true })
      return await this.devSessionRuntime.runTurn({
        prompt,
        workspacePath: devSession.workspacePath,
        account: devSession.account,
        sessionId: devSession.claudeSessionId,
        abortController: run.abortController,
        onSession: async (sessionId) => {
          rememberSession(sessionId)
          await this.devSessionRepository.update(devSession.id, { claudeSessionId: sessionId })
        },
        onProgress: (text) => this.send(reply, `⏳ ${text}`),
        onTool: (toolName) => run.recordTool(toolName),
        askQuestion: (devQuestion) => this.askQuestion(run, devQuestion, reply),
        askPermission: (devPermissionRequest) => this.askPermission(run, devPermissionRequest, reply),
      })
    } catch (error) {
      this.logger.error({ event: LogEventEnum.DEV_SESSION_TURN_FAILED, devSessionId: devSession.id, projectSlug: devSession.projectSlug, error })
      return { outcome: DevTurnOutcomeEnum.FAILED }
    } finally {
      clearInterval(progressTimer)
      await this.markStopped(devSession.id)
    }
  }

  private async askQuestion(run: DevSessionRun, devQuestion: DevQuestionType, reply: ReplyType): Promise<string> {
    const answer = await run.waitOwner(() => this.send(reply, messages.buildQuestionText(devQuestion)))
    return answer === undefined ? INTERRUPTED_MESSAGE : interpretQuestionAnswer(devQuestion, answer)
  }

  private async askPermission(run: DevSessionRun, devPermissionRequest: DevPermissionRequestType, reply: ReplyType): Promise<DevPermissionAnswerType> {
    const answer = await run.waitOwner(() => this.send(reply, messages.buildPermissionText(devPermissionRequest)))
    return answer === undefined ? { allowed: false, message: INTERRUPTED_MESSAGE } : interpretPermissionAnswer(answer)
  }

  private async sendProgress(run: DevSessionRun, reply: ReplyType): Promise<void> {
    if (run.isWaitingOwner) return
    await this.send(reply, `⏳ ${messages.buildProgressText(pickActivity(run))}`)
  }

  private async markStopped(devSessionId: string): Promise<void> {
    try {
      await this.devSessionRepository.update(devSessionId, { running: false })
    } catch (error) {
      this.logger.error({ event: LogEventEnum.DEV_SESSION_TURN_FAILED, devSessionId, error })
    }
  }

  private async recordHandled(devSession: DevSessionType, messageId: string): Promise<void> {
    const handledMessageIds = [...devSession.handledMessageIds, messageId].slice(-MAX_HANDLED_MESSAGES)
    await this.devSessionRepository.update(devSession.id, { handledMessageIds })
  }

  private async sendHandled(reply: ReplyType, text: string): Promise<boolean> {
    await this.send(reply, text)
    return true
  }

  private async send(reply: ReplyType, text: string): Promise<void> {
    for (const part of messages.splitMessage(redactSecretText(text))) await this.sendWithRetry(reply, part)
  }

  // Falha de envio não derruba a rodada: o trabalho já feito vale mais que o aviso.
  private async sendWithRetry(reply: ReplyType, text: string): Promise<void> {
    for (const delay of [...SEND_RETRY_DELAYS_MS, undefined]) {
      try {
        return await reply(text)
      } catch (error) {
        if (delay === undefined) this.logger.error({ event: LogEventEnum.DEV_SESSION_REPLY_FAILED, error })
        else await new Promise((resolve) => setTimeout(resolve, delay))
      }
    }
  }
}

function pickActivity({ startedAt, toolCalls, lastTool }: DevSessionRun) {
  return { startedAt, toolCalls, lastTool }
}

function findProject(projectEntities: ProjectEntity[], name: string): ProjectEntity | undefined {
  const wanted = normalizeName(name)
  return projectEntities.find((projectEntity) =>
    [projectEntity.slug, projectEntity.name, ...projectEntity.aliases].some((candidate) => normalizeName(candidate) === wanted),
  )
}

function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}
