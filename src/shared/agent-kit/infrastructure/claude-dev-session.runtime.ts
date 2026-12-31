import { existsSync } from 'node:fs'
import { Injectable } from '@nestjs/common'
import { query } from '@anthropic-ai/claude-agent-sdk'
import type { CanUseTool, Options, PermissionResult, SDKMessage, SDKResultMessage } from '@anthropic-ai/claude-agent-sdk'
import { createEnvironment } from '../../infrastructure/configuration/environment.configuration.js'
import { DevSessionRuntimePort } from '../application/ports/dev-session-runtime.port.js'
import type { DevQuestionType, DevTurnInputType, DevTurnResultType } from '../application/ports/dev-session-runtime.port.js'
import { AgentAccountEnum } from '../domain/agent-account.enum.js'
import { DevTurnOutcomeEnum } from '../domain/dev-turn-outcome.enum.js'
import { AnthropicEnvironmentSchema } from './anthropic-environment.schema.js'
import { buildClaudeAccountEnvironment } from './claude-account.environment.js'
import { extractRejectionResetsAt, reportsQuotaRejection } from './claude-quota.js'
import { buildDestructiveCommandApprovalHooks } from './destructive-command.hook.js'
import { DevSessionEnvironmentSchema } from './dev-session-environment.schema.js'
import { buildProjectSettingsOptions } from './project-settings.factory.js'
import { buildSecretFileHooks } from './secret-file.hook.js'

const RUNTIME_NAME = 'dev-session'
const QUESTION_TOOL_NAME = 'AskUserQuestion'
const MAX_SUMMARY_LENGTH = 1500
const DEFAULT_DENIAL = 'O dono não autorizou.'
const LIMIT_SUBTYPES: readonly string[] = ['error_max_turns', 'error_max_budget_usd']

const DEV_SESSION_INSTRUCTIONS = [
  'Você está numa sessão de desenvolvimento contínua com o dono do projeto, que lê e responde pelo WhatsApp, no celular.',
  '- Responda em português, curto e direto, começando pelo resultado. Sem tabelas; código só quando ajuda.',
  '- Quando uma decisão for mesmo dele, use a ferramenta AskUserQuestion. O que der para verificar ou tiver um padrão razoável, resolva você.',
  '- Você trabalha numa worktree própria, num ramo só desta sessão. Faça commits quando ele pedir; push e comandos destrutivos pedem a autorização dele sozinhos.',
  '- Se node_modules for um link simbólico, ele aponta para as dependências da pasta principal. Antes de instalar ou remover pacotes, apague só o link (rm node_modules) e instale aqui.',
  '- Processos em segundo plano terminam junto com a sua resposta: não prometa avisar depois.',
].join('\n')

type TurnStateType = { pendingText?: string; quotaExhausted: boolean; resetsAt?: Date; resultMessage?: SDKResultMessage }

// Um processo do Claude por mensagem do dono, sempre retomando a mesma conversa: a memória fica na sessão gravada em disco
// e sobrevive a um restart do NOUS.
@Injectable()
export class ClaudeDevSessionRuntime extends DevSessionRuntimePort {
  private readonly environment = createEnvironment(AnthropicEnvironmentSchema)
  private readonly devSessionEnvironment = createEnvironment(DevSessionEnvironmentSchema)

  findAccountProblem(account: AgentAccountEnum): string | undefined {
    if (account !== AgentAccountEnum.WORK) return undefined
    const { AGENT_WORK_CLAUDE_CONFIG_DIR: workDirectory } = this.environment
    return workDirectory && existsSync(workDirectory) ? undefined : 'o login da conta de trabalho do Claude não existe nesta máquina'
  }

  async runTurn(devTurnInput: DevTurnInputType): Promise<DevTurnResultType> {
    const turnState: TurnStateType = { quotaExhausted: false }
    try {
      for await (const message of query({ prompt: devTurnInput.prompt, options: this.buildOptions(devTurnInput) }))
        await this.trackMessage(message, devTurnInput, turnState)
    } catch (error) {
      // Depois de um resultado de erro o SDK também lança: o resultado já diz o que houve.
      if (!devTurnInput.abortController.signal.aborted && !turnState.quotaExhausted && !turnState.resultMessage) throw error
    }
    return buildTurnResult(turnState, devTurnInput.abortController.signal.aborted)
  }

  private buildOptions(devTurnInput: DevTurnInputType): Options {
    return {
      model: this.devSessionEnvironment.AGENT_DEV_SESSION_MODEL ?? this.environment.ANTHROPIC_MODEL,
      cwd: devTurnInput.workspacePath,
      resume: devTurnInput.sessionId,
      abortController: devTurnInput.abortController,
      tools: { type: 'preset', preset: 'claude_code' },
      systemPrompt: { type: 'preset', preset: 'claude_code', append: DEV_SESSION_INSTRUCTIONS },
      skills: 'all',
      ...this.buildProjectOptions(devTurnInput.workspacePath),
      // Sem isto a sessão herdaria os conectores da conta claude.ai (Gmail, GitBook...).
      strictMcpConfig: true,
      ...this.buildPermissionOptions(),
      hooks: { PreToolUse: [...buildSecretFileHooks(), ...(this.environment.AGENT_ROOT_ACCESS ? [] : buildDestructiveCommandApprovalHooks())] },
      canUseTool: buildPermissionCallback(devTurnInput),
      maxBudgetUsd: this.devSessionEnvironment.AGENT_DEV_SESSION_MAX_BUDGET_USD,
      env: buildClaudeAccountEnvironment(RUNTIME_NAME, this.environment, devTurnInput.account),
    }
  }

  private buildProjectOptions(workspacePath: string): Pick<Options, 'settingSources' | 'settings'> {
    const { settingSources, settings } = buildProjectSettingsOptions(workspacePath)
    return { settingSources, settings }
  }

  // Com acesso total, só a pergunta do Claude e o comando destrutivo chegam ao dono; sem ele, cada comando fora da edição pede o "sim".
  private buildPermissionOptions(): Pick<Options, 'permissionMode' | 'allowDangerouslySkipPermissions'> {
    if (!this.environment.AGENT_FULL_ACCESS) return { permissionMode: 'acceptEdits' }
    return { permissionMode: 'bypassPermissions', allowDangerouslySkipPermissions: true }
  }

  private async trackMessage(message: SDKMessage, devTurnInput: DevTurnInputType, turnState: TurnStateType): Promise<void> {
    if (reportsQuotaRejection(message)) turnState.quotaExhausted = true
    turnState.resetsAt = extractRejectionResetsAt(message) ?? turnState.resetsAt
    if (message.type === 'system' && message.subtype === 'init') await devTurnInput.onSession(message.session_id)
    if (message.type === 'result') turnState.resultMessage = message
    // Texto de subagente é trabalho interno: o dono lê só a conversa principal.
    if (message.type !== 'assistant' || message.parent_tool_use_id) return
    for (const contentBlock of message.message.content) {
      if (contentBlock.type === 'text') turnState.pendingText = [turnState.pendingText, contentBlock.text].filter(Boolean).join('\n\n')
      if (contentBlock.type === 'tool_use') {
        devTurnInput.onTool(contentBlock.name)
        await this.sendPendingText(devTurnInput, turnState)
      }
    }
  }

  // Texto seguido de ferramenta é andamento; o que sobra no fim é a resposta.
  private async sendPendingText(devTurnInput: DevTurnInputType, turnState: TurnStateType): Promise<void> {
    const { pendingText } = turnState
    turnState.pendingText = undefined
    if (pendingText?.trim()) await devTurnInput.onProgress(pendingText)
  }
}

function buildTurnResult(turnState: TurnStateType, aborted: boolean): DevTurnResultType {
  const { resultMessage, quotaExhausted, resetsAt, pendingText } = turnState
  if (aborted) return { outcome: DevTurnOutcomeEnum.INTERRUPTED }
  // O aviso de cota pode vir antes de o uso extra assumir a chamada: resultado bom prevalece.
  if (resultMessage?.subtype === 'success' && !resultMessage.is_error)
    return { outcome: DevTurnOutcomeEnum.COMPLETED, text: resultMessage.result || pendingText }
  if (quotaExhausted) return { outcome: DevTurnOutcomeEnum.QUOTA_EXHAUSTED, resetsAt }
  if (resultMessage && LIMIT_SUBTYPES.includes(resultMessage.subtype)) return { outcome: DevTurnOutcomeEnum.LIMIT_REACHED, text: pendingText }
  return { outcome: DevTurnOutcomeEnum.FAILED, text: pendingText }
}

function buildPermissionCallback(devTurnInput: DevTurnInputType): CanUseTool {
  return async (toolName, toolInput, { decisionReason }): Promise<PermissionResult> => {
    if (toolName === QUESTION_TOOL_NAME) return answerQuestions(toolInput, devTurnInput)
    const devPermissionAnswer = await devTurnInput.askPermission({ toolName, summary: summarizeToolInput(toolInput), reason: decisionReason })
    if (devPermissionAnswer.allowed) return { behavior: 'allow', updatedInput: toolInput }
    return { behavior: 'deny', message: devPermissionAnswer.message ?? DEFAULT_DENIAL }
  }
}

// Uma pergunta por mensagem: no celular, responder várias de uma vez confunde qual número é de qual.
async function answerQuestions(toolInput: Record<string, unknown>, devTurnInput: DevTurnInputType): Promise<PermissionResult> {
  const answers: Record<string, string> = {}
  for (const devQuestion of extractQuestions(toolInput)) answers[devQuestion.question] = await devTurnInput.askQuestion(devQuestion)
  return { behavior: 'allow', updatedInput: { ...toolInput, answers } }
}

function extractQuestions(toolInput: Record<string, unknown>): DevQuestionType[] {
  const questions = (toolInput.questions ?? []) as (Partial<DevQuestionType> & { question: string })[]
  return questions.map(({ question, options, multiSelect }) => ({ question, options: options ?? [], multiSelect: Boolean(multiSelect) }))
}

export function summarizeToolInput(toolInput: Record<string, unknown>): string {
  const { command, plan, file_path: filePath, url } = toolInput
  const text = [command, plan, filePath, url].find((value) => typeof value === 'string') ?? JSON.stringify(toolInput)
  // Comando cortado sem aviso faria o dono autorizar o que não leu.
  return text.length > MAX_SUMMARY_LENGTH ? `${text.slice(0, MAX_SUMMARY_LENGTH)}\n[cortado: faltam ${text.length - MAX_SUMMARY_LENGTH} caracteres]` : text
}
