import { AgentProviderEnum } from '../../../../shared/agent-kit/domain/agent-provider.enum.js'
import type { ArgosAgent } from '../../../agents/index.js'
import { ArgosProviderEnum } from '../../domain/enums/argos-provider.enum.js'
import { type ReviewProviderCapabilitiesType, ReviewProviderPort, type ReviewProviderResultType } from '../../domain/ports/review-provider.port.js'
import type { ArgosSubjectType } from '../../domain/types/argos-review.type.js'

const RUNTIME_PROVIDERS: Record<ArgosProviderEnum.CLAUDE | ArgosProviderEnum.CODEX, AgentProviderEnum> = {
  [ArgosProviderEnum.CLAUDE]: AgentProviderEnum.ANTHROPIC,
  [ArgosProviderEnum.CODEX]: AgentProviderEnum.CODEX,
}

// Claude e Codex passam pelo mesmo runtime: login, telemetria e redação de segredo já resolvidos lá.
export class AgentReviewProvider extends ReviewProviderPort {
  readonly capabilities: ReviewProviderCapabilitiesType

  constructor(
    readonly name: ArgosProviderEnum.CLAUDE | ArgosProviderEnum.CODEX,
    private readonly argosAgent: ArgosAgent,
    private readonly model: string,
  ) {
    super()
    const isClaude = name === ArgosProviderEnum.CLAUDE
    this.capabilities = { evaluatesContent: true, reportsCostUsd: isClaude, cancelable: isClaude }
  }

  async evaluate(argosSubject: ArgosSubjectType, abortController: AbortController): Promise<ReviewProviderResultType> {
    const { goal, answer, evidence, previousFollowUps } = argosSubject
    const agentExecutionResult = await this.argosAgent.execute(
      { goal, answer, evidence, previousFollowUps, provider: RUNTIME_PROVIDERS[this.name], model: this.model || undefined },
      { abortController },
    )
    return {
      output: agentExecutionResult.output,
      usage: {
        executionId: agentExecutionResult.executionId,
        durationMs: agentExecutionResult.durationMs,
        costUsd: this.capabilities.reportsCostUsd ? agentExecutionResult.costUsd : undefined,
      },
    }
  }
}
