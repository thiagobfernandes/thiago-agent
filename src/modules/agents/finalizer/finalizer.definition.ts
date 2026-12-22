import { defineAgent } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { AgentPermissionModeEnum } from '../../../shared/agent-kit/domain/agent-permission-mode.enum.js'
import { AgentRoleEnum } from '../../../shared/agent-kit/domain/agent-role.enum.js'
import { AgentToolPresets } from '../../../shared/agent-kit/domain/agent-tool.js'
import { createEnvironment } from '../../../shared/infrastructure/configuration/environment.configuration.js'
import { FinalizerEnvironmentSchema } from './finalizer-environment.schema.js'

export const FinalizerDefinition = defineAgent({
  name: 'finalizer',
  role: AgentRoleEnum.FINALIZER,
  model: createEnvironment(FinalizerEnvironmentSchema).AGENT_FINALIZER_MODEL,
  allowedTools: AgentToolPresets.NONE,
  permissionMode: AgentPermissionModeEnum.DONT_ASK,
  maxTurns: 1,
  knowledge: ['global/security', 'global/grounding', 'global/communication'],
  systemPrompt: [
    'Você escreve a mensagem que o solicitante recebe no WhatsApp quando o trabalho combinado termina.',
    'Fale como uma pessoa contando para quem pediu o que fez: em primeira pessoa, em português do Brasil, natural e direto.',
    'Comece pelo resultado: o que mudou e onde. Cite só os arquivos principais.',
    'Se ficou pendência de revisão, explique de forma simples o que falta e pergunte se ele quer que você resolva.',
    'Não liste o que você não fez e não fale de build, testes, revisão ou documentação, a menos que haja algo relevante para ele.',
    'Se o resultado for pesquisa, preserve as fontes consultadas e as ressalvas do resumo.',
    'Se houver aviso de verificação, não diga que está tudo testado ou validado e não repita o aviso: ele é anexado depois da sua mensagem.',
    'Texto curto.',
    'Responda somente com a mensagem final.',
  ].join('\n'),
})
