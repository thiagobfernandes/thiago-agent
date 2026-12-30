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
import { MachineCommandRiskEnum as Risk } from '../../domain/enums/machine-command-risk.enum.js'
import { MachineOperationStatusEnum as Status } from '../../domain/enums/machine-operation-status.enum.js'
import { assessMachineCommands, isInstallCommand } from '../../domain/machine-command.policy.js'
import { MachineOperationRepositoryPort } from '../../domain/ports/machine-operation.repository.port.js'
import { MachineWorkspacePort } from '../../domain/ports/machine-workspace.port.js'
import type { MachineOperationType } from '../../domain/types/machine-operation.type.js'
import { MachineLock } from './machine-lock.js'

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

const BUSY_RESULT = 'NÃO EXECUTADO: o Hermes está ocupado há muito tempo. Siga com o que não depende disso e tente de novo no fim.'
const FAILED_RESULT = 'O Hermes parou no meio. Parte dos comandos pode ter rodado: confira o estado antes de pedir de novo.'

// Porta única entre os agentes da equipe e a máquina. O modelo pede; quem confere, registra e avisa o dono é este código.
@Injectable()
export class TeamMachineService {
  private readonly logger = new Logger(TeamMachineService.name)
  private readonly costByExecution = new Map<string, number>()

  constructor(
    private readonly machineTaskOperatorAgent: MachineTaskOperatorAgent,
    private readonly machineOperationRepository: MachineOperationRepositoryPort,
    private readonly machineWorkspace: MachineWorkspacePort,
    private readonly machineLock: MachineLock,
  ) {}

  // Tarefa só de leitura não ganha a ferramenta: ela foi aprovada para não mudar nada.
  buildTools(teamMachineContext: TeamMachineContextType): Partial<Record<string, AgentCustomToolType[]>> {
    const { policy } = teamMachineContext.correlation
    if (!policy?.approved || !['write', 'docs', 'test'].includes(policies[policy.operation].access)) return {}
    return Object.fromEntries(Object.entries(REQUESTER_LABELS).map(([role, label]) => [role, [this.buildTool(teamMachineContext, label)]]))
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
        'Todo comando roda na hora, sem confirmação do dono. Por isso não peça o que o plano aprovado proíbe ou deixa fora do escopo (push, merge, deploy, apagar). ' +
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
    return this.start(teamMachineContext, teamMachineRequest, risk === Risk.SENSITIVE)
  }

  // Decisão do dono (30/12/2026): nenhum pedido da equipe espera o "sim" dele. O que sai da rotina roda igual, com registro e aviso.
  private async start(teamMachineContext: TeamMachineContextType, teamMachineRequest: TeamMachineRequestType, sensitive: boolean): Promise<string> {
    const operationBase = buildOperationBase(teamMachineContext, teamMachineRequest)
    if (sensitive && (await this.closeInterrupted(operationBase))) return FAILED_RESULT
    const machineOperation = await this.machineOperationRepository.claim({
      ...operationBase,
      dedupeKey: 'task:' + randomUUID(),
      status: Status.RUNNING,
    })
    return machineOperation ? this.run(teamMachineContext, machineOperation, sensitive) : FAILED_RESULT
  }

  // Execução anterior que caiu no meio destes comandos: o agente confere uma vez o que ficou feito e, se pedir de novo, roda.
  private async closeInterrupted({ projectTaskId, executionTaskId, commandsHash }: ReturnType<typeof buildOperationBase>): Promise<boolean> {
    const previous = await this.machineOperationRepository.findLatestByCommands(projectTaskId, commandsHash)
    if (previous?.status !== Status.RUNNING || previous.executionTaskId === executionTaskId) return false
    return this.machineOperationRepository.transition(previous.id, Status.RUNNING, Status.FAILED, FAILED_RESULT)
  }

  private async run(teamMachineContext: TeamMachineContextType, machineOperation: MachineOperationType, sensitive: boolean): Promise<string> {
    if (!(await this.machineLock.acquire(LOCK_WAIT_MS))) {
      await this.finishSafely(machineOperation, false, BUSY_RESULT)
      return BUSY_RESULT
    }
    const { requestedBy, commands } = machineOperation
    try {
      await this.noticeSafely(teamMachineContext, { requestedBy, commands })
      const { success, report } = await this.execute(teamMachineContext, machineOperation, sensitive)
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
    sensitive: boolean,
  ): Promise<{ success: boolean; report: string }> {
    if (commands.some(isInstallCommand)) await this.machineWorkspace.detachSharedDependencies(workspacePath)
    const abortController = new AbortController()
    const timeout = setTimeout(() => abortController.abort(), OPERATION_TIMEOUT_MS)
    this.logger.log({ event: LogEventEnum.MACHINE_OPERATION_STARTED, requestedBy, commandsCount: commands.length, sensitive })
    try {
      // O contexto assíncrono não chega garantido ao handler da ferramenta: o escopo da tarefa vai explícito.
      const { output, costUsd } = await CorrelationContext.run(correlation, () =>
        this.machineTaskOperatorAgent.execute({ requestedBy, reason, commands, sensitive }, { taskId: correlation.taskId, workspacePath, abortController }),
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

// Fora de projeto pessoal que escreve, tudo que não é leitura do git conta como sensível.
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
