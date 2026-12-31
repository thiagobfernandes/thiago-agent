import { redactSecretText } from '../../application/secret-text.redactor.js'
import { activity } from '../domain/activity.js'
import { repositoryAudit } from './repository-audit.tool.js'
import { Operation } from '../domain/operation-policy.js'
import { INVALID_STRUCTURED_OUTPUT } from '../domain/agent-output.error.js'
import { applyPolicy } from '../application/services/policy-engine.js'
import { routeAccount, routeContextProjectAccount } from '../application/services/account-router.js'
import type { ModelDecisionType } from '../domain/model-decision.type.js'
import { rm } from 'node:fs/promises'
import path from 'node:path'
import { createSdkMcpServer, ModelUsage, Options, SDKAssistantMessage, SDKMessage, SDKResultMessage, tool } from '@anthropic-ai/claude-agent-sdk'
import { Injectable, Optional } from '@nestjs/common'
import { z } from 'zod'
import { ExceptionStatusEnum } from '../../domain/enums/exception-status.enum.js'
import { DomainException } from '../../domain/exceptions/domain.exception.js'
import { createEnvironment } from '../../infrastructure/configuration/environment.configuration.js'
import { CorrelationContext } from '../../observability/context/correlation-context.js'
import { AgentRuntimePort } from '../application/ports/agent-runtime.port.js'
import { AgentContextComposerService } from '../application/services/agent-context-composer.service.js'
import { AgentExecutionTrackerService } from '../application/services/agent-execution-tracker.service.js'
import { AgentToolProviderRegistry } from '../application/services/agent-tool-provider.registry.js'
import { AgentAccountEnum } from '../domain/agent-account.enum.js'
import { AgentDefinitionType } from '../domain/agent-definition.type.js'
import { AgentRoleEnum, HELPER_ROLES, UNRESTRICTED_ROLES } from '../domain/agent-role.enum.js'
import { AgentExecutionMetricsType, AgentTokenUsageType } from '../domain/agent-execution-metrics.type.js'
import { AgentExecutionInputType, AgentExecutionResultType } from '../domain/agent-execution.type.js'
import { AgentExecutionEntity } from '../domain/agent-execution.entity.js'
import { AgentPermissionModeEnum } from '../domain/agent-permission-mode.enum.js'
import { AgentProviderEnum } from '../domain/agent-provider.enum.js'
import { AgentCustomToolType } from '../domain/agent-tool.js'
import { AgentMcpServersEnvironmentSchema } from './agent-mcp-servers-environment.schema.js'
import { buildExternalMcpServers, buildExternalMcpToolRules } from './agent-mcp-servers.factory.js'
import { buildAgentSkillOptions, SKILL_TOOL_NAME, validateAgentSkills } from './agent-skills.factory.js'
import { AnthropicEnvironmentSchema } from './anthropic-environment.schema.js'
import { AgentUsageLimitError } from '../domain/agent-usage-limit.error.js'
import { ClaudeQuotaExhausted, extractRejectionResetsAt, queryAfterQuotaCheck, reportsQuotaRejection } from './claude-quota.js'
import { runLocalCodex } from './codex-local.runtime.js'
import { extractCodexResetsAt, isCodexUsageLimit } from './codex-usage-limit.js'
import { buildDestructiveCommandHooks } from './destructive-command.hook.js'
import { buildOperationAccessHooks } from './operation-access.hook.js'
import { buildExactCommandHooks } from './exact-command.hook.js'
import { buildSecretFileHooks } from './secret-file.hook.js'
import { buildUndeclaredMcpToolHooks } from './undeclared-mcp-tool.hook.js'
import { EffortPolicyEnum, TokenOptimizationEnvironmentSchema } from './token-optimization-environment.schema.js'
import { buildTokenOptimizationHooks, TokenOptimizationHooksType } from './token-optimization.hooks.js'
import { ToolOutputMeter } from './tool-output.meter.js'
import { buildProjectSettingsOptions, parseProjectList, type ProjectSettingsOptionsType, usesProjectSettings } from './project-settings.factory.js'

const CUSTOM_TOOLS_SERVER_NAME = 'agent-tools'
const DIRECTORIES_SEPARATOR = ','
const MAX_SKILL_NAME_LENGTH = 80
// O Claude esgotou o limite de uso e a etapa caiu no Codex, na mesma conta e com as mesmas permissões.
const CLAUDE_QUOTA_FALLBACK = 'claude_quota_exhausted'

type AttemptRoutingType = { model?: string; provider: AgentProviderEnum; decision?: ModelDecisionType; fallbackReason?: string }

type RequestedToolType = { toolName: string; skillName?: string }

type EffortType = NonNullable<Options['effort']>

const SUPPORT_EFFORT_ROLES: ReadonlySet<string> = new Set([AgentRoleEnum.SUPERVISOR, AgentRoleEnum.REVIEWER])

type CustomToolCallResultType = { content: Array<{ type: 'text'; text: string }>; isError?: boolean }

// Dentro de storage/documents, que o envio pelo WhatsApp já aceita: a imagem gerada sai como anexo sem cópia extra.
const GENERATED_IMAGES_PATH = 'storage/documents/generated'
@Injectable()
export class ClaudeAgentSdkRuntime extends AgentRuntimePort {
  private readonly environment = createEnvironment(AnthropicEnvironmentSchema)
  private readonly mcpServersEnvironment = createEnvironment(AgentMcpServersEnvironmentSchema)
  private readonly tokenEnvironment = createEnvironment(TokenOptimizationEnvironmentSchema)
  private readonly skillsPath = path.resolve(process.cwd(), this.environment.AGENT_SKILLS_PATH)

  constructor(
    private readonly agentExecutionTracker: AgentExecutionTrackerService,
    private readonly agentContextComposer: AgentContextComposerService,
    @Optional() private readonly agentToolProviderRegistry?: AgentToolProviderRegistry,
  ) {
    super()
  }

  async run<Output>(definition: AgentDefinitionType<Output>, input: AgentExecutionInputType): Promise<AgentExecutionResultType<Output>> {
    const projectScope = CorrelationContext.get()
    definition = applyPolicy(definition, projectScope, input.taskId, this.environment.AGENT_FULL_ACCESS)
    input = { ...input, prompt: redactSecretText(input.prompt) }
    const audit = projectScope.policy?.operation === Operation.Audit && definition.role === 'developer' ? projectScope.policy : undefined
    const repositories = audit?.auditRepositories ?? []
    const verified = new Set<string>()
    if (audit?.fetch && (!repositories.length || !input.workspacePath)) throw Error('Fetch sem repositório autorizado')
    if (audit && input.workspacePath && repositories.length) {
      const tool = repositoryAudit(input.workspacePath, repositories, !!audit.fetch)
      definition = {
        ...definition,
        customTools: [
          ...(definition.customTools ?? []),
          {
            ...tool,
            handle: async (args) => {
              const selection = z.object(tool.input).parse(args)
              const result = await tool.handle(selection)
              verified.add(selection.repository)
              return result
            },
          },
        ],
      }
    }
    const verify = (result: AgentExecutionResultType<Output>) => {
      if (audit?.fetch && repositories.some((repository) => !verified.has(repository))) throw Error('Faltam evidências do fetch dos repositórios autorizados')
      return result
    }
    const {
      account,
      model: claudeModel,
      decision,
    } = projectScope.contextProject
      ? routeContextProjectAccount(definition.role, projectScope.contextProject, this.environment, definition.economyModel, definition.model)
      : routeAccount(definition.role, projectScope.policy, this.environment, definition.economyModel, definition.model)
    if (input.account && input.account !== account) throw Error('Conta solicitada fora do escopo autorizado')
    input = { ...input, account }
    definition = this.withProvidedTools(definition, input, projectScope)
    if (projectScope.policy?.confidential && definition.role === 'finalizer') throw Error('Entrega confidencial exige resumo local')
    const codexModel = (definition.economyModel && this.environment.AGENT_CODEX_ECONOMY_MODEL) || this.environment.AGENT_CODEX_MODEL
    if (definition.role === AgentRoleEnum.ARGOS && definition.provider === AgentProviderEnum.CODEX)
      return this.runCodexAttempt(definition, input, { model: definition.model ?? codexModel, provider: AgentProviderEnum.CODEX, decision })
    if (definition.generatesImages) return this.runCodexAttempt(definition, input, { model: codexModel, provider: AgentProviderEnum.CODEX, decision })
    if (input.sessionId?.startsWith('codex:'))
      return verify(await this.runCodexAttempt(definition, input, { model: codexModel, provider: AgentProviderEnum.CODEX, decision }))
    try {
      return verify(await this.runAttempt(definition, input, { model: claudeModel, provider: AgentProviderEnum.ANTHROPIC, decision }))
    } catch (error) {
      if (!(error instanceof ClaudeQuotaExhausted)) throw error
      // O revisor não troca de provedor sozinho: a escolha é do dono, na configuração.
      if (definition.role === AgentRoleEnum.ARGOS) throw new AgentUsageLimitError(error.resetsAt)
      // O operador já pode ter executado comandos: recomeçar em outro provedor repetiria o efeito.
      if (definition.role === AgentRoleEnum.MACHINE_OPERATOR) throw new AgentUsageLimitError(error.resetsAt)
      // Sem como cair no Codex (sessão do Claude retomada, conta de trabalho sem login do Codex), a tarefa pausa até o limite liberar.
      if (input.sessionId || (account === AgentAccountEnum.WORK && !this.environment.AGENT_WORK_CODEX_HOME)) throw new AgentUsageLimitError(error.resetsAt)
      return verify(
        await this.runCodexAttempt(
          definition,
          input,
          { model: codexModel, provider: AgentProviderEnum.CODEX, decision, fallbackReason: CLAUDE_QUOTA_FALLBACK },
          error.resetsAt,
        ),
      )
    }
  }

  // Hermes e leitor econômico para qualquer agente (decisão do dono, 30/12/2026). Os auxiliares não recebem auxiliares (sem recursão),
  // e o que a definição ou a tarefa já trouxe com o mesmo nome prevalece.
  private withProvidedTools<Output>(
    definition: AgentDefinitionType<Output>,
    input: AgentExecutionInputType,
    projectScope: ReturnType<typeof CorrelationContext.get>,
  ): AgentDefinitionType<Output> {
    if (!this.agentToolProviderRegistry || HELPER_ROLES.has(definition.role) || definition.generatesImages) return definition
    const customTools = definition.customTools ?? []
    const existingNames = new Set(customTools.map((agentCustomTool) => agentCustomTool.name))
    const providedTools = this.agentToolProviderRegistry
      .buildTools({
        agentName: definition.name,
        agentRole: definition.role,
        workspacePath: this.findWorkingDirectory(definition, input) ?? process.cwd(),
        account: input.account ?? AgentAccountEnum.PERSONAL,
        correlation: projectScope,
        canRead: this.extractToolNames(definition.allowedTools).includes('Read'),
      })
      .filter((agentCustomTool) => !existingNames.has(agentCustomTool.name))
    return providedTools.length ? { ...definition, customTools: [...customTools, ...providedTools] } : definition
  }

  // Cota do Codex esgotada pausa a tarefa até o horário que ele informa, em vez de virar erro comum retentado a cada minuto.
  private async runCodexAttempt<Output>(
    definition: AgentDefinitionType<Output>,
    input: AgentExecutionInputType,
    attemptRouting: AttemptRoutingType,
    claudeResetsAt?: Date,
  ) {
    try {
      return await this.runAttempt(definition, input, attemptRouting)
    } catch (error) {
      if (!isCodexUsageLimit(error)) throw error
      throw new AgentUsageLimitError(extractCodexResetsAt(error.message, new Date()) ?? claudeResetsAt)
    }
  }

  private async runAttempt<Output>(definition: AgentDefinitionType<Output>, input: AgentExecutionInputType, attemptRouting: AttemptRoutingType) {
    const { model, provider } = attemptRouting
    const agentExecutionEntity = await this.agentExecutionTracker.start({
      taskId: input.taskId ?? CorrelationContext.get().taskId,
      agentId: definition.name,
      agentRole: definition.role,
      provider,
      model: model ?? 'codex',
      metadata: {
        operation: CorrelationContext.get().policy?.operation,
        complexity: CorrelationContext.get().policy?.complexity,
        maxTurns: definition.maxTurns,
        permissionMode: definition.permissionMode,
        fullAccess: this.hasFullAccess(definition),
        allowedTools: definition.allowedTools,
        customTools: definition.customTools?.map((agentCustomTool) => agentCustomTool.name) ?? [],
        mcpServers: definition.mcpServers?.map((mcpServerAccess) => mcpServerAccess.server) ?? [],
        knowledge: definition.knowledge ?? [],
        skills: definition.skills ?? [],
        structuredOutput: Boolean(definition.outputSchema),
        resumed: Boolean(input.sessionId),
        account: input.account ?? AgentAccountEnum.PERSONAL,
        modelDecision: attemptRouting.decision,
        fallbackReason: attemptRouting.fallbackReason,
        effort: provider === AgentProviderEnum.ANTHROPIC ? this.findEffort(definition) : undefined,
        projectSettings: provider === AgentProviderEnum.ANTHROPIC && this.usesProjectSettings(definition) ? true : undefined,
      },
    })
    const correlationContext = {
      executionId: agentExecutionEntity.id,
      taskId: agentExecutionEntity.taskId,
      agentId: definition.name,
      agentRole: definition.role,
    }
    return CorrelationContext.run(correlationContext, () =>
      this.agentExecutionTracker.runWithHeartbeat(agentExecutionEntity, () =>
        provider === AgentProviderEnum.CODEX
          ? this.executeCodex(definition, input, agentExecutionEntity, model)
          : this.executeTracked<Output>(definition, input, model ?? this.environment.ANTHROPIC_MODEL, agentExecutionEntity),
      ),
    )
  }

  private composeSystemPrompt<Output>(definition: AgentDefinitionType<Output>): Promise<string> {
    const servers = buildExternalMcpServers(definition.mcpServers ?? [], this.mcpServersEnvironment)
    return this.agentContextComposer.composeSystemPrompt(definition, Object.keys(servers))
  }

  private async executeCodex<Output>(
    definition: AgentDefinitionType<Output>,
    input: AgentExecutionInputType,
    execution: AgentExecutionEntity,
    model?: string,
  ): Promise<AgentExecutionResultType<Output>> {
    const started = Date.now()
    try {
      const home = input.account === AgentAccountEnum.WORK ? this.environment.AGENT_WORK_CODEX_HOME : undefined
      if (home && path.resolve(home) === path.resolve(process.env.CODEX_HOME ?? path.join(process.env.HOME ?? '', '.codex')))
        throw Error('Diretório Codex profissional precisa ser isolado')
      if (input.account === AgentAccountEnum.WORK && !home) throw new Error('AGENT_WORK_CODEX_HOME is required for the work fallback')
      // O Codex não informa custo em USD: lá o limite é o maxTurns da definição, e o teto em USD vale só no Claude.
      await validateAgentSkills(definition.skills ?? [], this.skillsPath)
      const result = await runLocalCodex(definition, {
        prompt: input.prompt,
        instructions: await this.composeSystemPrompt(definition),
        workspace: this.findWorkingDirectory(definition, input) ?? process.cwd(),
        skillsRoot: this.skillsPath,
        mcpEnvironment: this.mcpServersEnvironment,
        home,
        model,
        sessionId: input.sessionId?.slice('codex:'.length),
        imagesDirectory: definition.generatesImages ? path.resolve(process.cwd(), GENERATED_IMAGES_PATH, execution.id) : undefined,
        nativeProject: !definition.confinedTo && this.usesProjectSettings(definition),
        onSession: async (id, model) => {
          CorrelationContext.assign({ sessionId: id })
          await this.agentExecutionTracker.recordSession(execution, id, model)
        },
        observe: (event) => this.agentExecutionTracker.observe?.(execution, event),
        onTool: async (name) => {
          await this.agentExecutionTracker.recordProgress(execution)
          await this.agentExecutionTracker.recordToolRequest(execution, name)
        },
      })
      const durationMs = Date.now() - started
      await this.agentExecutionTracker.complete(execution, {
        durationMs,
        durationApiMs: 0,
        turns: result.turns,
        tokenUsage: result.tokenUsage,
        estimatedCostUsd: 0,
        metadata: { costAvailable: false, durationApiAvailable: false },
      })
      return {
        output: result.output,
        executionId: execution.id,
        sessionId: result.sessionId,
        turns: result.turns,
        costUsd: 0,
        durationMs,
        ...(result.generatedFiles?.length ? { generatedFiles: result.generatedFiles } : {}),
      }
    } catch (error) {
      await this.agentExecutionTracker.fail(execution, error instanceof Error ? error.message : 'Codex execution failed')
      throw error
    }
  }

  private async executeTracked<Output>(
    definition: AgentDefinitionType<Output>,
    input: AgentExecutionInputType,
    model: string,
    agentExecutionEntity: AgentExecutionEntity,
  ): Promise<AgentExecutionResultType<Output>> {
    const meter = this.buildToolOutputMeter()
    try {
      const resultMessage = await this.executeQueryOrFail(definition, input, model, agentExecutionEntity, meter)
      const agentExecutionMetrics = this.withToolOutputSummary(this.extractMetrics(resultMessage), meter)
      const output = await this.extractOutputOrFail(definition, resultMessage, agentExecutionEntity, agentExecutionMetrics)
      await this.agentExecutionTracker.complete(agentExecutionEntity, agentExecutionMetrics)
      return this.buildExecutionResult(output, resultMessage, agentExecutionEntity)
    } finally {
      await this.removeToolOutputs(agentExecutionEntity)
    }
  }

  private buildToolOutputMeter(): ToolOutputMeter | undefined {
    if (!this.tokenEnvironment.AGENT_TOKEN_METER) return undefined
    return new ToolOutputMeter({
      readGate: this.tokenEnvironment.AGENT_TOKEN_READ_GATE,
      bashTrim: this.tokenEnvironment.AGENT_TOKEN_BASH_TRIM,
      repeatRead: this.tokenEnvironment.AGENT_TOKEN_REPEAT_READ,
    })
  }

  private withToolOutputSummary(agentExecutionMetrics: AgentExecutionMetricsType, meter?: ToolOutputMeter): AgentExecutionMetricsType {
    if (!meter) return agentExecutionMetrics
    return { ...agentExecutionMetrics, metadata: { ...agentExecutionMetrics.metadata, toolOutput: meter.buildSummary() } }
  }

  // As saídas completas do Bash cortado só servem durante a execução; apagar no fim evita acumular conteúdo em disco.
  private async removeToolOutputs(agentExecutionEntity: AgentExecutionEntity): Promise<void> {
    const directory = path.resolve(process.cwd(), this.tokenEnvironment.AGENT_TOKEN_OUTPUTS_PATH, agentExecutionEntity.id.replace(/[^A-Za-z0-9_-]/g, ''))
    await rm(directory, { recursive: true, force: true }).catch(() => undefined)
  }

  private async extractOutputOrFail<Output>(
    definition: AgentDefinitionType<Output>,
    resultMessage: SDKResultMessage,
    agentExecutionEntity: AgentExecutionEntity,
    agentExecutionMetrics: AgentExecutionMetricsType,
  ): Promise<Output> {
    try {
      return this.extractOutput(definition, resultMessage)
    } catch (error) {
      await this.agentExecutionTracker.fail(agentExecutionEntity, error instanceof DomainException ? error.detail : String(error), agentExecutionMetrics)
      throw error
    }
  }

  private extractOutput<Output>(definition: AgentDefinitionType<Output>, resultMessage: SDKResultMessage): Output {
    if (resultMessage.subtype !== 'success') {
      throw new DomainException(
        `run-agent-${definition.name}`,
        resultMessage.subtype,
        resultMessage.errors.join('; ') || resultMessage.subtype,
        ExceptionStatusEnum.INTERNAL,
      )
    }
    if (resultMessage.is_error) {
      throw new DomainException(`run-agent-${definition.name}`, 'provider error', resultMessage.result, ExceptionStatusEnum.INTERNAL)
    }
    if (!definition.outputSchema) {
      return resultMessage.result as Output
    }
    const parsedOutput = definition.outputSchema.safeParse(resultMessage.structured_output)
    if (!parsedOutput.success) {
      throw new DomainException(`run-agent-${definition.name}`, INVALID_STRUCTURED_OUTPUT, z.prettifyError(parsedOutput.error), ExceptionStatusEnum.INTERNAL)
    }
    return parsedOutput.data
  }

  private async executeQueryOrFail<Output>(
    definition: AgentDefinitionType<Output>,
    input: AgentExecutionInputType,
    model: string,
    agentExecutionEntity: AgentExecutionEntity,
    meter?: ToolOutputMeter,
  ): Promise<SDKResultMessage> {
    try {
      return await this.executeQuery(definition, input, model, agentExecutionEntity, meter)
    } catch (error) {
      await this.agentExecutionTracker.fail(agentExecutionEntity, error instanceof Error ? error.message : String(error))
      throw error
    }
  }

  private async executeQuery<Output>(
    definition: AgentDefinitionType<Output>,
    input: AgentExecutionInputType,
    model: string,
    agentExecutionEntity: AgentExecutionEntity,
    meter?: ToolOutputMeter,
  ): Promise<SDKResultMessage> {
    await validateAgentSkills(definition.skills ?? [], this.skillsPath)
    const systemPrompt = await this.composeSystemPrompt(definition)
    const tokenHooks = meter ? this.buildTokenHooks(definition, meter, agentExecutionEntity.id) : undefined
    const options = { ...this.buildOptions(definition, input, model, tokenHooks), systemPrompt }
    const requested = new Map<string, { tool: string; input: { command?: string; path?: string } }>()
    const canceled = new Set<string>()
    options.hooks = {
      ...options.hooks,
      PostToolUseFailure: [
        ...(options.hooks?.PostToolUseFailure ?? []),
        {
          hooks: [
            async (hook) => {
              if (hook.hook_event_name === 'PostToolUseFailure' && hook.is_interrupt && canceled.size < 256) canceled.add(hook.tool_use_id)
              return {}
            },
          ],
        },
      ],
    }
    const stream = queryAfterQuotaCheck(input.prompt, options)
    let requestedTool = false
    for await (const message of stream) {
      if (reportsQuotaRejection(message)) {
        // Depois de usar ferramenta, não troca de motor no meio: a tarefa pausa e a etapa recomeça quando o limite liberar.
        if (requestedTool) throw new AgentUsageLimitError(extractRejectionResetsAt(message))
        throw new ClaudeQuotaExhausted(extractRejectionResetsAt(message))
      }
      if (message.type === 'assistant' && this.extractRequestedTools(message).length) requestedTool = true
      if (message.type === 'result') {
        return message
      }
      // Nova tentativa da API é espera, não progresso.
      if (!(message.type === 'system' && message.subtype === 'api_retry')) await this.agentExecutionTracker.recordProgress(agentExecutionEntity)
      await this.trackStreamMessage(message, agentExecutionEntity, requested, canceled, options.cwd)
    }
    throw new DomainException(`run-agent-${definition.name}`, 'no result', 'agent finished without a result message', ExceptionStatusEnum.INTERNAL)
  }

  private async trackStreamMessage(
    message: SDKMessage,
    agentExecutionEntity: AgentExecutionEntity,
    requested: Map<string, { tool: string; input: { command?: string; path?: string } }>,
    canceled: Set<string>,
    workspace?: string,
  ): Promise<void> {
    if (message.type === 'system' && message.subtype === 'init') {
      CorrelationContext.assign({ sessionId: message.session_id })
      await this.agentExecutionTracker.recordSession(agentExecutionEntity, message.session_id, message.model)
      return
    }
    if (message.type === 'system' && message.subtype === 'api_retry') {
      await this.agentExecutionTracker.recordApiRetry(agentExecutionEntity, {
        attempt: message.attempt,
        maxRetries: message.max_retries,
        errorStatus: message.error_status,
        error: message.error,
      })
      return
    }
    const observe = (event: import('../domain/activity.js').Observation) => this.agentExecutionTracker.observe?.(agentExecutionEntity, event)
    if (message.type === 'tool_progress') observe({ id: message.tool_use_id, tool: message.tool_name, phase: 'running' })
    if (message.type === 'user' && Array.isArray(message.message.content)) {
      for (const block of message.message.content)
        if (block.type === 'tool_result') {
          const id = block.tool_use_id
          const action = requested.get(id)
          const result = message.tool_use_result
          const exitCode = result && typeof result === 'object' && 'exitCode' in result ? result.exitCode : undefined
          const file = result && typeof result === 'object' && 'file' in result ? result.file : undefined
          const range =
            file && typeof file === 'object' && 'startLine' in file && 'numLines' in file ? { start: file.startLine, count: file.numLines } : undefined
          observe({
            ...action,
            id,
            phase: canceled.delete(id) ? 'canceled' : block.is_error ? 'failed' : 'success',
            output: action?.tool === 'Read' ? undefined : block.content,
            range,
            exitCode,
          })
          requested.delete(id)
        }
    }
    if (message.type === 'assistant') {
      for (const block of message.message.content)
        if (block.type === 'tool_use') {
          const input = block.input
          const normalized =
            workspace &&
            input &&
            typeof input === 'object' &&
            'file_path' in input &&
            typeof input.file_path === 'string' &&
            path.isAbsolute(input.file_path) &&
            !input.file_path.split('/').includes('..')
              ? { ...input, file_path: path.relative(workspace, input.file_path) }
              : input
          const event = { id: block.id, tool: block.name, input: normalized, phase: 'requested' as const }
          observe(event)
          if (block.id && requested.size < 256) {
            const { cmd, path, tool } = activity(event).details
            requested.set(block.id, { tool, input: { command: cmd, path } })
          }
        }
      for (const requestedTool of this.extractRequestedTools(message)) {
        await this.agentExecutionTracker.recordToolRequest(agentExecutionEntity, requestedTool.toolName, requestedTool.skillName)
      }
    }
  }

  private extractRequestedTools(assistantMessage: SDKAssistantMessage): RequestedToolType[] {
    return assistantMessage.message.content.flatMap((contentBlock) =>
      contentBlock.type === 'tool_use' ? [{ toolName: contentBlock.name, skillName: this.extractSkillName(contentBlock.name, contentBlock.input) }] : [],
    )
  }

  // Única exceção à regra de não registrar input: o nome da skill vem de uma lista fechada e mostra se ela é usada de fato.
  private extractSkillName(toolName: string, toolInput: unknown): string | undefined {
    if (toolName !== SKILL_TOOL_NAME || typeof toolInput !== 'object' || toolInput === null || !('skill' in toolInput)) return undefined
    return String(toolInput.skill).slice(0, MAX_SKILL_NAME_LENGTH)
  }

  /**
   * Custo: total_cost_usd (estimativa do SDK, inclui subagentes e chamadas internas).
   * Tokens: soma de modelUsage (campo indicado pelo SDK para contabilidade); `usage` cobre só o loop principal
   * e é usado apenas quando modelUsage vem vazio (resultados de erro de inicialização).
   */
  private extractMetrics(resultMessage: SDKResultMessage): AgentExecutionMetricsType {
    return {
      durationMs: resultMessage.duration_ms,
      durationApiMs: resultMessage.duration_api_ms,
      turns: resultMessage.num_turns,
      tokenUsage: this.extractTokenUsage(resultMessage),
      estimatedCostUsd: resultMessage.total_cost_usd,
      metadata: {
        resultSubtype: resultMessage.subtype,
        stopReason: resultMessage.stop_reason,
        permissionDenials: resultMessage.permission_denials.length,
        modelUsage: this.buildModelUsageMetadata(resultMessage.modelUsage),
      },
    }
  }

  private extractTokenUsage(resultMessage: SDKResultMessage): AgentTokenUsageType {
    const modelUsages = Object.values(resultMessage.modelUsage)
    if (modelUsages.length === 0) {
      return {
        inputTokens: resultMessage.usage.input_tokens,
        outputTokens: resultMessage.usage.output_tokens,
        cacheReadInputTokens: resultMessage.usage.cache_read_input_tokens,
        cacheCreationInputTokens: resultMessage.usage.cache_creation_input_tokens,
      }
    }
    return modelUsages.reduce<AgentTokenUsageType>(
      (tokenUsage, modelUsage) => ({
        inputTokens: tokenUsage.inputTokens + modelUsage.inputTokens,
        outputTokens: tokenUsage.outputTokens + modelUsage.outputTokens,
        cacheReadInputTokens: tokenUsage.cacheReadInputTokens + modelUsage.cacheReadInputTokens,
        cacheCreationInputTokens: tokenUsage.cacheCreationInputTokens + modelUsage.cacheCreationInputTokens,
      }),
      { inputTokens: 0, outputTokens: 0, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 },
    )
  }

  private buildModelUsageMetadata(modelUsageByModel: Record<string, ModelUsage>): Record<string, Record<string, number>> {
    return Object.fromEntries(
      Object.entries(modelUsageByModel).map(([modelName, modelUsage]) => [
        modelName,
        {
          inputTokens: modelUsage.inputTokens,
          outputTokens: modelUsage.outputTokens,
          cacheReadInputTokens: modelUsage.cacheReadInputTokens,
          cacheCreationInputTokens: modelUsage.cacheCreationInputTokens,
          costUsd: modelUsage.costUSD,
        },
      ]),
    )
  }

  private buildTokenHooks<Output>(definition: AgentDefinitionType<Output>, meter: ToolOutputMeter, executionId: string): TokenOptimizationHooksType {
    return buildTokenOptimizationHooks({ meter, environment: this.tokenEnvironment, executionId, measureOnly: this.hasUnrestrictedAccess(definition) })
  }

  private buildOptions<Output>(
    definition: AgentDefinitionType<Output>,
    input: AgentExecutionInputType,
    model: string,
    tokenHooks?: TokenOptimizationHooksType,
  ): Options {
    const mcpServers = this.buildMcpServers(definition)
    const toolNames = this.extractToolNames(definition.allowedTools)
    const agentSkillOptions = buildAgentSkillOptions(definition.skills ?? [], this.skillsPath, toolNames)
    const allowedTools = [
      ...definition.allowedTools,
      ...(agentSkillOptions?.toolRules ?? []),
      ...this.buildCustomToolRules(definition),
      ...this.buildExternalToolRules(definition, mcpServers),
    ]
    const projectSettings = this.buildProjectSettings(definition, input)
    return {
      model,
      tools: this.buildToolNames(toolNames, agentSkillOptions?.toolNames, projectSettings),
      allowedTools,
      skills: this.buildSkillList(agentSkillOptions?.skills, projectSettings),
      plugins: agentSkillOptions?.plugins,
      hooks: this.buildHooks(definition, allowedTools, tokenHooks),
      mcpServers,
      // settingSources não cobre os conectores da conta claude.ai (Gmail, GitBook...): sem isto os agentes os herdariam.
      strictMcpConfig: true,
      ...this.buildPermissionOptions(definition),
      maxTurns: definition.maxTurns,
      ...this.buildEffortOption(definition),
      maxBudgetUsd: this.environment.AGENT_MAX_BUDGET_USD,
      cwd: this.findWorkingDirectory(definition, input),
      resume: input.sessionId,
      ...(input.abortController ? { abortController: input.abortController } : {}),
      settingSources: projectSettings?.settingSources ?? [],
      ...(projectSettings ? { settings: projectSettings.settings } : {}),
      env: this.buildAccountEnvironment(definition, input.account),
      outputFormat: definition.outputSchema ? { type: 'json_schema', schema: this.buildJsonSchema(definition.outputSchema) } : undefined,
    }
  }

  private buildProjectSettings<Output>(definition: AgentDefinitionType<Output>, input: AgentExecutionInputType): ProjectSettingsOptionsType | undefined {
    const workingDirectory = this.findWorkingDirectory(definition, input)
    if (!workingDirectory || definition.confinedTo || !this.usesProjectSettings(definition)) return undefined
    return buildProjectSettingsOptions(workingDirectory)
  }

  private usesProjectSettings<Output>(definition: AgentDefinitionType<Output>): boolean {
    return usesProjectSettings(definition.role, CorrelationContext.get().policy?.slug, parseProjectList(this.environment.AGENT_NATIVE_PROJECTS))
  }

  private buildToolNames(toolNames: string[], skillToolNames: string[] = [], projectSettings?: ProjectSettingsOptionsType): string[] {
    const projectSkillTools = projectSettings?.skillNames.length ? [SKILL_TOOL_NAME] : []
    return [...new Set([...toolNames, ...skillToolNames, ...projectSkillTools])]
  }

  // `skills` é lista de permissão: sem os nomes do projeto, o SDK esconderia as skills que o .claude/ dele trouxe.
  private buildSkillList(agentSkills: Options['skills'], projectSettings?: ProjectSettingsOptionsType): Options['skills'] {
    if (!projectSettings?.skillNames.length || agentSkills === 'all') return agentSkills
    return [...(agentSkills ?? []), ...projectSettings.skillNames]
  }

  // Segurança antes de economia (ADR-T02): o gate de leitura só vê o que os hooks de proteção deixaram passar.
  private buildHooks<Output>(definition: AgentDefinitionType<Output>, allowedTools: string[], tokenHooks?: TokenOptimizationHooksType): Options['hooks'] {
    const protection = [...buildUndeclaredMcpToolHooks(allowedTools), ...(this.hasUnrestrictedAccess(definition) ? [] : this.buildProtectionHooks(definition))]
    if (!tokenHooks) return { PreToolUse: protection }
    return {
      PreToolUse: [...protection, ...(tokenHooks.PreToolUse ?? [])],
      PostToolUse: tokenHooks.PostToolUse,
      PreCompact: tokenHooks.PreCompact,
    }
  }

  private buildEffortOption<Output>(definition: AgentDefinitionType<Output>): Pick<Options, 'effort'> {
    const effort = this.findEffort(definition)
    return effort ? { effort } : {}
  }

  // Esforço menor só onde o diagnóstico mostrou folga: Finalizer (redação) e plano/revisão de complexidade baixa ou média.
  // Developer, Documentation e complexidade alta seguem no padrão do SDK.
  private findEffort<Output>(definition: AgentDefinitionType<Output>): EffortType | undefined {
    if (this.tokenEnvironment.AGENT_EFFORT_POLICY !== EffortPolicyEnum.BY_ROLE) return undefined
    if (definition.role === AgentRoleEnum.FINALIZER) return 'low'
    const complexity = CorrelationContext.get().policy?.complexity
    if (SUPPORT_EFFORT_ROLES.has(definition.role) && complexity && complexity !== 'high') return 'medium'
    return undefined
  }

  private findWorkingDirectory<Output>(definition: AgentDefinitionType<Output>, input: AgentExecutionInputType): string | undefined {
    if (definition.confinedTo) return path.resolve(process.cwd(), definition.confinedTo)
    return input.workspacePath ?? this.environment.AGENT_WORKSPACE_PATH
  }

  // Acesso total ignora o modo da definição: sem checagem de permissão e com leitura/escrita fora do cwd.
  // As ferramentas continuam as do papel do agente (o Reviewer segue sem Edit/Write), só deixam de ser limitadas.
  // Ferramentas MCP são a exceção: as não declaradas seguem negadas pelo hook (buildUndeclaredMcpToolHooks).
  private buildPermissionOptions<Output>(
    definition: AgentDefinitionType<Output>,
  ): Pick<Options, 'permissionMode' | 'allowDangerouslySkipPermissions' | 'additionalDirectories'> {
    if (!this.hasFullAccess(definition) && !this.hasUnrestrictedAccess(definition)) return { permissionMode: definition.permissionMode }
    return {
      permissionMode: AgentPermissionModeEnum.BYPASS_PERMISSIONS,
      allowDangerouslySkipPermissions: true,
      additionalDirectories: this.environment.AGENT_ADDITIONAL_DIRECTORIES.split(DIRECTORIES_SEPARATOR),
    }
  }

  // Vale também para tarefa de projeto aprovada (applyPolicy já conferiu projeto, cartão e aprovação). Ficam de fora os
  // especialistas presos a uma pasta (confinedTo) e o Atlas, que só planeja.
  private hasFullAccess<Output>(definition: AgentDefinitionType<Output>): boolean {
    return (
      this.environment.AGENT_FULL_ACCESS &&
      !definition.confinedTo &&
      definition.role !== 'project_manager' &&
      definition.role !== AgentRoleEnum.ARGOS &&
      // O leitor fica na pasta de quem pediu: ler fora dela é pedido ao Hermes.
      definition.role !== AgentRoleEnum.BULK_READER
    )
  }

  private buildProtectionHooks<Output>(definition: AgentDefinitionType<Output>): NonNullable<NonNullable<Options['hooks']>['PreToolUse']> {
    // A lista exata substitui o hook de comando destrutivo: o dono liberou os pedidos da equipe ao Hermes (30/12/2026).
    if (definition.commandAllowlist)
      return [...buildExactCommandHooks(definition.commandAllowlist), ...buildSecretFileHooks(), ...buildOperationAccessHooks(undefined, true)]
    return [
      ...(this.hasRootAccess(definition) ? [] : buildDestructiveCommandHooks()),
      ...buildSecretFileHooks(),
      ...buildOperationAccessHooks(undefined, this.hasFullAccess(definition)),
    ]
  }

  // Decisão do dono (24/12/2026, .claude/rules/09-james-acesso-irrestrito.md): o James e o operador da máquina, na rodada do dono, fazem
  // o que for pedido na máquina, sem hook de comando destrutivo, de segredo ou de operação. Não reintroduza proteção aqui sem o dono pedir.
  private hasUnrestrictedAccess<Output>(definition: AgentDefinitionType<Output>): boolean {
    return definition.unrestricted === true && UNRESTRICTED_ROLES.has(definition.role)
  }

  // Acesso root (AGENT_ROOT_ACCESS, decisão do dono em 23/12/2026): quem já tem acesso total roda sem o hook de comando
  // destrutivo (sudo, rm -r, git push...). O hook de arquivo de segredo continua valendo.
  private hasRootAccess<Output>(definition: AgentDefinitionType<Output>): boolean {
    return this.environment.AGENT_ROOT_ACCESS && this.hasFullAccess(definition)
  }

  // Cada conta (pessoal x trabalho) é um login diferente do Claude, guardado no CLAUDE_CONFIG_DIR, como nos aliases claude-dev/claude-work.
  // A autenticação de integrações é exclusiva dos adapters do NOUS.
  private buildAccountEnvironment<Output>(definition: AgentDefinitionType<Output>, account?: AgentAccountEnum): Options['env'] {
    const claudeConfigDir = this.findClaudeConfigDirOrFail(definition, account ?? AgentAccountEnum.PERSONAL)
    const env = Object.fromEntries(
      Object.entries(process.env).filter(
        ([key]) =>
          /^(HOME|PATH|LANG|LC_\w+|USER|SHELL|TMPDIR|XDG_RUNTIME_DIR|TERM|TZ|NODE_EXTRA_CA_CERTS)$/.test(key) ||
          (account !== AgentAccountEnum.WORK && !claudeConfigDir && /^(ANTHROPIC_API_KEY|CLAUDE_CODE_OAUTH_TOKEN)$/.test(key)),
      ),
    )
    return claudeConfigDir ? { ...env, CLAUDE_CONFIG_DIR: claudeConfigDir } : env
  }

  // Sem diretório da conta de trabalho, rodar na conta pessoal usaria o login errado: melhor falhar.
  private findClaudeConfigDirOrFail<Output>(definition: AgentDefinitionType<Output>, account: AgentAccountEnum): string | undefined {
    if (account === AgentAccountEnum.PERSONAL) {
      return this.environment.AGENT_PERSONAL_CLAUDE_CONFIG_DIR || undefined
    }
    if (!this.environment.AGENT_WORK_CLAUDE_CONFIG_DIR) {
      throw new DomainException(
        `run-agent-${definition.name}`,
        'missing configuration',
        'AGENT_WORK_CLAUDE_CONFIG_DIR is required to run agents on the work account',
        ExceptionStatusEnum.INTERNAL,
      )
    }
    if (
      path.resolve(this.environment.AGENT_WORK_CLAUDE_CONFIG_DIR) ===
      path.resolve(this.environment.AGENT_PERSONAL_CLAUDE_CONFIG_DIR || path.join(process.env.HOME ?? '', '.claude'))
    )
      throw Error('Diretórios de login profissional e pessoal devem ser distintos')
    return this.environment.AGENT_WORK_CLAUDE_CONFIG_DIR
  }

  /** 'Bash(npm test:*)' -> 'Bash': `tools` recebe nomes, `allowedTools` recebe as regras completas. */
  private extractToolNames(allowedTools: readonly string[]): string[] {
    return [...new Set(allowedTools.map((allowedTool) => allowedTool.split('(')[0]))]
  }

  private buildCustomToolRules<Output>(definition: AgentDefinitionType<Output>): string[] {
    return (definition.customTools ?? []).map((agentCustomTool) => `mcp__${CUSTOM_TOOLS_SERVER_NAME}__${agentCustomTool.name}`)
  }

  private buildExternalToolRules<Output>(definition: AgentDefinitionType<Output>, mcpServers: Options['mcpServers']): string[] {
    return buildExternalMcpToolRules(definition.mcpServers ?? [], Object.keys(mcpServers ?? {}))
  }

  private buildMcpServers<Output>(definition: AgentDefinitionType<Output>): Options['mcpServers'] {
    const mcpServers = { ...buildExternalMcpServers(definition.mcpServers ?? [], this.mcpServersEnvironment), ...this.buildCustomToolsServer(definition) }
    return Object.keys(mcpServers).length > 0 ? mcpServers : undefined
  }

  private buildCustomToolsServer<Output>(definition: AgentDefinitionType<Output>): NonNullable<Options['mcpServers']> {
    if (!definition.customTools?.length) {
      return {}
    }
    const sdkTools = definition.customTools.map((agentCustomTool) => this.buildSdkTool(agentCustomTool))
    return { [CUSTOM_TOOLS_SERVER_NAME]: createSdkMcpServer({ name: CUSTOM_TOOLS_SERVER_NAME, tools: sdkTools }) }
  }

  private buildSdkTool(agentCustomTool: AgentCustomToolType) {
    return tool(agentCustomTool.name, agentCustomTool.description, agentCustomTool.input, (toolInput) => this.executeCustomTool(agentCustomTool, toolInput))
  }

  /** Erro do handler volta ao modelo como resultado de ferramenta (isError), sem derrubar a execução. */
  private async executeCustomTool(agentCustomTool: AgentCustomToolType, toolInput: Record<string, unknown>): Promise<CustomToolCallResultType> {
    try {
      const toolResult = await agentCustomTool.handle(toolInput)
      return { content: [{ type: 'text', text: typeof toolResult === 'string' ? toolResult : JSON.stringify(toolResult) }] }
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }] }
    }
  }

  private buildJsonSchema<Output>(outputSchema: z.ZodType<Output>): Record<string, unknown> {
    const { $schema: _draft, ...jsonSchema } = z.toJSONSchema(outputSchema)
    return jsonSchema
  }

  private buildExecutionResult<Output>(
    output: Output,
    resultMessage: SDKResultMessage,
    agentExecutionEntity: AgentExecutionEntity,
  ): AgentExecutionResultType<Output> {
    return {
      output,
      executionId: agentExecutionEntity.id,
      sessionId: resultMessage.session_id,
      costUsd: resultMessage.total_cost_usd,
      turns: resultMessage.num_turns,
      durationMs: resultMessage.duration_ms,
    }
  }
}
