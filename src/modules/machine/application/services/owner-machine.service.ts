import { createHash, randomUUID } from 'node:crypto'
import { Injectable, Logger } from '@nestjs/common'
import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import type { ReceivedDocumentType } from '../../../../shared/agent-kit/domain/request-envelope.js'
import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { CorrelationContext } from '../../../../shared/observability/context/correlation-context.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { MachineOperatorAgent } from '../../../agents/index.js'
import type { ConversationTurnType } from '../../../agents/index.js'
import { MachineOperationStatusEnum as Status } from '../../domain/enums/machine-operation-status.enum.js'
import { MachineOperationRepositoryPort } from '../../domain/ports/machine-operation.repository.port.js'
import type { MachineOperationType } from '../../domain/types/machine-operation.type.js'
import { MACHINE_BUSY_REPLY, MACHINE_FAILED_REPLY, MACHINE_REPEATED_REPLY, MACHINE_TIMEOUT_REPLY } from './machine-reply.builder.js'
import { MachineLock } from './machine-lock.js'

// Menor que a reserva do evento (15 min em InboundEventService). A espera pela vez conta dentro do mesmo prazo.
const OPERATION_TIMEOUT_MS = 14 * 60_000
const LOCK_WAIT_MS = 2 * 60_000
const OWNER_LABEL = 'dono'
const CLOSING_QUESTION = /\?[^?\n]{0,60}$/

export type OwnerMachineRequestType = {
  // Identidade da entrega no canal. Sem ela não há como reconhecer uma reentrega.
  eventKey?: string
  requesterId: string
  instruction: string
  originalMessage: string
  history: ConversationTurnType[]
  document?: ReceivedDocumentType
  project?: { slug: string; professional: boolean }
}

// Pedido direto do dono ao Hermes. Falha vira resposta, nunca exceção: liberar o evento faria a reentrega repetir os comandos.
@Injectable()
export class OwnerMachineService {
  private readonly logger = new Logger(OwnerMachineService.name)

  constructor(
    private readonly machineOperatorAgent: MachineOperatorAgent,
    private readonly machineOperationRepository: MachineOperationRepositoryPort,
    private readonly machineLock: MachineLock,
  ) {}

  async operate(ownerMachineRequest: OwnerMachineRequestType): Promise<string> {
    const dedupeKey = buildDedupeKey(ownerMachineRequest)
    const machineOperation = await this.machineOperationRepository.claim({
      dedupeKey,
      requesterId: ownerMachineRequest.requesterId,
      requestedBy: OWNER_LABEL,
      reason: redactSecretText(ownerMachineRequest.instruction),
      commands: [],
      status: Status.RUNNING,
    })
    if (!machineOperation) return this.answerRepeated(dedupeKey)
    if (!(await this.machineLock.acquire(LOCK_WAIT_MS))) return this.finish(machineOperation, Status.FAILED, MACHINE_BUSY_REPLY)
    try {
      return await this.run(machineOperation, ownerMachineRequest)
    } finally {
      this.machineLock.release()
    }
  }

  // O "sim" só volta para o Hermes se a pergunta dele ainda é a última coisa que o dono leu.
  async findOpenProposal(requesterId: string, lastAssistantText: string | undefined): Promise<string | undefined> {
    if (!lastAssistantText || !CLOSING_QUESTION.test(lastAssistantText.trim())) return undefined
    const machineOperation = await this.machineOperationRepository.findLatestByRequester(requesterId)
    return machineOperation?.report?.trim() === lastAssistantText.trim() ? machineOperation.report : undefined
  }

  private async run(machineOperation: MachineOperationType, ownerMachineRequest: OwnerMachineRequestType): Promise<string> {
    const { instruction, originalMessage, history, document, project } = ownerMachineRequest
    const abortController = new AbortController()
    const timeout = setTimeout(() => abortController.abort(), OPERATION_TIMEOUT_MS - LOCK_WAIT_MS)
    const execute = () => this.machineOperatorAgent.execute({ instruction, originalMessage, history, document }, { abortController })
    try {
      // Projeto profissional: mesma conta de trabalho do James nesta rodada.
      const { output } = project ? await CorrelationContext.run({ contextProject: project }, execute) : await execute()
      return await this.finish(machineOperation, Status.COMPLETED, output)
    } catch (error) {
      this.logger.error({ event: LogEventEnum.MACHINE_OPERATION_FAILED, agentRole: AgentRoleEnum.MACHINE_OPERATOR, error })
      return this.finish(machineOperation, Status.FAILED, abortController.signal.aborted ? MACHINE_TIMEOUT_REPLY : MACHINE_FAILED_REPLY)
    } finally {
      clearTimeout(timeout)
    }
  }

  private async answerRepeated(dedupeKey: string): Promise<string> {
    this.logger.warn({ event: LogEventEnum.MACHINE_OPERATION_REPEATED, agentRole: AgentRoleEnum.MACHINE_OPERATOR })
    return (await this.machineOperationRepository.findByDedupeKey(dedupeKey))?.report ?? MACHINE_REPEATED_REPLY
  }

  // O que rodou já rodou: não conseguir anotar o fim não pode virar erro para quem espera a resposta.
  private async finish(machineOperation: MachineOperationType, status: Status, reply: string): Promise<string> {
    const safeReply = redactSecretText(reply)
    try {
      await this.machineOperationRepository.transition(machineOperation.id, Status.RUNNING, status, safeReply)
    } catch (error) {
      this.logger.error({ event: LogEventEnum.MACHINE_OPERATION_PERSISTENCE_FAILED, error })
    }
    return safeReply
  }
}

function buildDedupeKey({ eventKey, requesterId }: OwnerMachineRequestType): string {
  return (
    'conversation:' +
    createHash('sha256')
      .update([requesterId, eventKey ?? randomUUID()].join('|'))
      .digest('hex')
  )
}
