import { createHash, randomUUID } from 'node:crypto'
import { Injectable, Logger } from '@nestjs/common'
import { z } from 'zod'
import { AgentRoleEnum } from '../../../../shared/agent-kit/domain/agent-role.enum.js'
import { type AgentCustomToolType, defineAgentTool } from '../../../../shared/agent-kit/domain/agent-tool.js'
import { policies } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { redactSecretText } from '../../../../shared/application/secret-text.redactor.js'
import { CorrelationContext, type CorrelationContextType } from '../../../../shared/observability/context/correlation-context.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { MachineTaskOperatorAgent } from '../../../agents/index.js'
import { classifyHumanAnswer, HumanAnswerKindEnum, HumanDecisionService } from '../../../project-management/index.js'
import { MachineCommandRiskEnum as Risk } from '../../domain/enums/machine-command-risk.enum.js'
import { MachineOperationStatusEnum as Status } from '../../domain/enums/machine-operation-status.enum.js'
import { assessMachineCommands, isInstallCommand } from '../../domain/machine-command.policy.js'
import { MachineOperationRepositoryPort } from '../../domain/ports/machine-operation.repository.port.js'
import { MachineWorkspacePort } from '../../domain/ports/machine-workspace.port.js'
import type { MachineOperationType } from '../../domain/types/machine-operation.type.js'
import { MachineLock } from './machine-lock.js'
import { buildMachineApprovalQuestion } from './machine-reply.builder.js'

export const MACHINE_REQUEST_TOOL_NAME = 'pedir_ao_hermes'

const MAX_COMMANDS = 10
const OPERATION_TIMEOUT_MS = 12 * 60_000
const LOCK_WAIT_MS = 12 * 60_000

// Quem trabalha dentro da tarefa. Atlas, James e Finalizer não executam: o plano, a conversa e o resumo levam o pedido.
const REQUESTER_LABELS: Partial<Record<AgentRoleEnum, string>> = {
  [AgentRoleEnum.SUPERVISOR]: 'Supervisor',
  [AgentRoleEnum.DEVELOPER]: 'Developer',
  [AgentRoleEnum.REVIEWER]: 'Reviewer',
  [AgentRoleEnum.DOCUMENTATION]: 'Documentation',
}

export type TeamMachineContextType = {
  // Escopo da tarefa: tarefa, projeto, política e cartão conferidos. É o que o Hermes recebe para rodar.
  correlation: CorrelationContextType
  projectTaskId: string
  workspacePath: string
  onNotice: (machineNotice: MachineNoticeType) => Promise<void>
}

export type MachineNoticeType = { requestedBy: string; commands: string[]; success?: boolean }

type TeamMachineRequestType = { requestedBy: string; reason: string; commands: string[] }

const AWAITING_OWNER_RESULT =
  'NÃO EXECUTADO: estes comandos precisam do sim do dono. O sistema vai parar a tarefa e fazer a pergunta com os comandos exatos. ' +
  'Pare agora e entregue o relatório do que já fez, sem procurar outro caminho. Depois do sim, peça de novo os mesmos comandos, iguais.'
const NOT_ASKABLE_RESULT =
  'NÃO EXECUTADO: isto precisa do sim do dono e nesta etapa a tarefa não para mais para perguntar. Registre no resumo o comando e o motivo.'
const DECLINED_RESULT = 'NÃO EXECUTADO: o dono não autorizou estes comandos. Siga sem eles ou explique no relatório o que ficou impedido.'
const BUSY_RESULT = 'NÃO EXECUTADO: o Hermes está ocupado há muito tempo. Siga com o que não depende disso e tente de novo no fim.'
const FAILED_RESULT = 'O Hermes parou no meio. Parte dos comandos pode ter rodado: confira o estado antes de pedir de novo.'

// Porta única entre os agentes da equipe e a máquina. O modelo pede; quem decide se roda, se pergunta ou se recusa é este código.
@Injectable()
export class TeamMachineService {
  private readonly logger = new Logger(TeamMachineService.name)
  private readonly costByExecution = new Map<string, number>()

  constructor(
    private readonly machineTaskOperatorAgent: MachineTaskOperatorAgent,
    private readonly machineOperationRepository: MachineOperationRepositoryPort,
    private readonly machineWorkspace: MachineWorkspacePort,
    private readonly humanDecisions: HumanDecisionService,
    private readonly machineLock: MachineLock,
  ) {}

  // Tarefa só de leitura não ganha a ferramenta: ela foi aprovada para não mudar nada.
  buildTools(teamMachineContext: TeamMachineContextType): Partial<Record<string, AgentCustomToolType[]>> {
    const { policy } = teamMachineContext.correlation
    if (!policy?.approved || !['write', 'docs', 'test'].includes(policies[policy.operation].access)) return {}
    return Object.fromEntries(Object.entries(REQUESTER_LABELS).map(([role, label]) => [role, [this.buildTool(teamMachineContext, label)]]))
  }

  // Pergunta pendente desta execução, já com os comandos exatos. O workflow para nela em vez de no texto do agente.
  async findApprovalQuestion(executionTaskId: string): Promise<string | undefined> {
    const machineOperation = await this.machineOperationRepository.findAwaitingByExecution(executionTaskId)
    return machineOperation && buildMachineApprovalQuestion(machineOperation)
  }

  // O gasto do Hermes entra no orçamento da tarefa junto com o da etapa que pediu.
  takeCost(executionTaskId: string): number {
    const costUsd = this.costByExecution.get(executionTaskId) ?? 0
    this.costByExecution.delete(executionTaskId)
    return costUsd
  }

  private buildTool(teamMachineContext: TeamMachineContextType, requestedBy: string): AgentCustomToolType {
    const machineRequestTool = defineAgentTool({
      name: MACHINE_REQUEST_TOOL_NAME,
      description:
        'Pede ao Hermes, o operador da máquina, que rode comandos na pasta da tarefa: git, criar pasta, instalar biblioteca e outros comandos de terminal. ' +
        'Rotina local (git status/add/commit/branch/fetch, mkdir dentro da pasta, npm install de pacote do registro) roda na hora. O resto (push, apagar, sudo, deploy, fora da pasta) só com o sim do dono, que o sistema pede. ' +
        'Escreva cada comando completo, numa linha, sem &&, pipe ou redirecionamento.',
      input: {
        motivo: z.string().trim().min(3).max(400).describe('Por que a tarefa precisa disso. O dono pode ler.'),
        comandos: z.array(z.string().trim().min(1).max(500)).min(1).max(MAX_COMMANDS),
      },
      handle: async ({ motivo, comandos }) => this.handleRequest(teamMachineContext, { requestedBy, reason: motivo, commands: comandos }),
    })
    return machineRequestTool as AgentCustomToolType
  }

  private async handleRequest(teamMachineContext: TeamMachineContextType, teamMachineRequest: TeamMachineRequestType): Promise<string> {
    const { reason, commands } = teamMachineRequest
    if (redactSecretText(commands.join('\n') + '\n' + reason) !== commands.join('\n') + '\n' + reason)
      return 'RECUSADO: há uma credencial no pedido. Nunca passe segredo em comando.'
    const { risk, reason: riskReason } = assessMachineCommands(commands, {
      workspacePath: teamMachineContext.workspacePath,
      autonomous: isAutonomous(teamMachineContext.correlation),
    })
    if (risk === Risk.REFUSED) return `RECUSADO: ${riskReason}.`
    if (risk === Risk.ROUTINE) return this.runRoutine(teamMachineContext, teamMachineRequest)
    return this.runWithOwner(teamMachineContext, teamMachineRequest)
  }

  private async runRoutine(teamMachineContext: TeamMachineContextType, teamMachineRequest: TeamMachineRequestType): Promise<string> {
    const machineOperation = await this.machineOperationRepository.claim({
      ...buildOperationBase(teamMachineContext, teamMachineRequest),
      dedupeKey: 'task:' + randomUUID(),
      status: Status.RUNNING,
    })
    return machineOperation ? this.run(teamMachineContext, machineOperation, false) : FAILED_RESULT
  }

  private async runWithOwner(teamMachineContext: TeamMachineContextType, teamMachineRequest: TeamMachineRequestType): Promise<string> {
    const operationBase = buildOperationBase(teamMachineContext, teamMachineRequest)
    const previous = await this.machineOperationRepository.findLatestByCommands(teamMachineContext.projectTaskId, operationBase.commandsHash)
    if (previous?.status === Status.AWAITING_OWNER) {
      const answerKind = await this.findOwnerAnswer(previous)
      if (answerKind === HumanAnswerKindEnum.AFFIRMATION || answerKind === HumanAnswerKindEnum.CONTINUE) return this.runApproved(teamMachineContext, previous)
      if (answerKind === HumanAnswerKindEnum.REFUSAL || answerKind === HumanAnswerKindEnum.DELEGATION) {
        await this.machineOperationRepository.transition(previous.id, Status.AWAITING_OWNER, Status.DECLINED)
        return DECLINED_RESULT
      }
      if (previous.executionTaskId === operationBase.executionTaskId) return AWAITING_OWNER_RESULT
    }
    if (previous?.status === Status.DECLINED) return DECLINED_RESULT
    if (teamMachineRequest.requestedBy === REQUESTER_LABELS[AgentRoleEnum.DOCUMENTATION]) return NOT_ASKABLE_RESULT
    await this.askOwner(operationBase, previous)
    return AWAITING_OWNER_RESULT
  }

  // Uma pergunta por execução e por conjunto de comandos. Execução anterior que começou e não terminou é dita na própria pergunta.
  private async askOwner(operationBase: ReturnType<typeof buildOperationBase>, previous: MachineOperationType | undefined): Promise<void> {
    const interrupted = previous?.status === Status.RUNNING
    await this.machineOperationRepository.claim({
      ...operationBase,
      reason: interrupted ? 'já começou antes e foi interrompido, pode ter sido feito. ' + operationBase.reason : operationBase.reason,
      dedupeKey: ['approval', operationBase.executionTaskId, operationBase.commandsHash, previous?.status ?? 'new'].join(':'),
      status: Status.AWAITING_OWNER,
    })
  }

  // Um sim, uma execução: a transição é atômica e a segunda tentativa não encontra mais a autorização.
  private async runApproved(teamMachineContext: TeamMachineContextType, machineOperation: MachineOperationType): Promise<string> {
    const claimed = await this.machineOperationRepository.transition(machineOperation.id, Status.AWAITING_OWNER, Status.RUNNING)
    return claimed ? this.run(teamMachineContext, machineOperation, true) : FAILED_RESULT
  }

  // Só conta a resposta registrada do dono à pergunta destes comandos. Texto de agente ou de cartão não autoriza nada.
  private async findOwnerAnswer(machineOperation: MachineOperationType): Promise<HumanAnswerKindEnum | undefined> {
    const question = redactSecretText(buildMachineApprovalQuestion(machineOperation))
    const humanDecision = (await this.humanDecisions.findManyByTask(machineOperation.projectTaskId!)).findLast(
      (candidate) => candidate.executionTaskId === machineOperation.executionTaskId && candidate.question.includes(question),
    )
    return humanDecision?.response ? classifyHumanAnswer(humanDecision.response) : undefined
  }

  private async run(teamMachineContext: TeamMachineContextType, machineOperation: MachineOperationType, authorizedByOwner: boolean): Promise<string> {
    if (!(await this.machineLock.acquire(LOCK_WAIT_MS))) {
      await this.finishSafely(machineOperation, false, BUSY_RESULT)
      return BUSY_RESULT
    }
    const { requestedBy, commands } = machineOperation
    try {
      await this.noticeSafely(teamMachineContext, { requestedBy, commands })
      const { success, report } = await this.execute(teamMachineContext, machineOperation, authorizedByOwner)
      await this.finishSafely(machineOperation, success, report)
      await this.noticeSafely(teamMachineContext, { requestedBy, commands, success })
      return `${success ? 'FEITO' : 'FALHOU'}: ${report}`
    } catch (error) {
      this.logger.error({ event: LogEventEnum.MACHINE_OPERATION_FAILED, agentRole: AgentRoleEnum.MACHINE_OPERATOR, error })
      await this.finishSafely(machineOperation, false, FAILED_RESULT)
      await this.noticeSafely(teamMachineContext, { requestedBy, commands, success: false })
      return FAILED_RESULT
    } finally {
      this.machineLock.release()
    }
  }

  private async execute(
    { correlation, workspacePath }: TeamMachineContextType,
    { requestedBy, reason, commands }: MachineOperationType,
    authorizedByOwner: boolean,
  ): Promise<{ success: boolean; report: string }> {
    if (commands.some(isInstallCommand)) await this.machineWorkspace.detachSharedDependencies(workspacePath)
    const abortController = new AbortController()
    const timeout = setTimeout(() => abortController.abort(), OPERATION_TIMEOUT_MS)
    this.logger.log({ event: LogEventEnum.MACHINE_OPERATION_STARTED, requestedBy, commandsCount: commands.length, authorizedByOwner })
    try {
      // O contexto assíncrono não chega garantido ao handler da ferramenta: o escopo da tarefa vai explícito.
      const { output, costUsd } = await CorrelationContext.run(correlation, () =>
        this.machineTaskOperatorAgent.execute(
          { requestedBy, reason, commands, authorizedByOwner },
          { taskId: correlation.taskId, workspacePath, abortController },
        ),
      )
      this.costByExecution.set(correlation.taskId!, (this.costByExecution.get(correlation.taskId!) ?? 0) + costUsd)
      this.logger.log({ event: LogEventEnum.MACHINE_OPERATION_FINISHED, requestedBy, success: output.success })
      return { success: output.success, report: redactSecretText(output.report) }
    } finally {
      clearTimeout(timeout)
    }
  }

  private async finishSafely(machineOperation: MachineOperationType, success: boolean, report: string): Promise<void> {
    try {
      await this.machineOperationRepository.transition(machineOperation.id, Status.RUNNING, success ? Status.COMPLETED : Status.FAILED, report)
    } catch (error) {
      this.logger.error({ event: LogEventEnum.MACHINE_OPERATION_PERSISTENCE_FAILED, error })
    }
  }

  private async noticeSafely(teamMachineContext: TeamMachineContextType, machineNotice: MachineNoticeType): Promise<void> {
    try {
      await teamMachineContext.onNotice(machineNotice)
    } catch (error) {
      this.logger.warn({ event: LogEventEnum.TASK_NOTIFICATION_FAILED, error })
    }
  }
}

// Projeto profissional sempre pergunta. Documentação e validação só leem o git sem perguntar.
function isAutonomous({ policy }: CorrelationContextType): boolean {
  return Boolean(policy) && !policy!.professional && !policy!.confidential && policies[policy!.operation].access === 'write'
}

function buildOperationBase({ correlation, projectTaskId }: TeamMachineContextType, { requestedBy, reason, commands }: TeamMachineRequestType) {
  return {
    projectTaskId,
    executionTaskId: correlation.taskId,
    requestedBy,
    reason,
    commands,
    commandsHash: createHash('sha256').update(JSON.stringify(commands)).digest('hex'),
  }
}
