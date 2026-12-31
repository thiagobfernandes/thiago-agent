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
  // Mais de um turno: ele também tem o pedir_ao_hermes, e cada pedido gasta um turno antes da mensagem final.
  maxTurns: 6,
  knowledge: ['global/security', 'global/grounding', 'global/hermes', 'global/communication'],
  systemPrompt: [
    'Você escreve a mensagem que o solicitante recebe no WhatsApp quando o trabalho combinado termina.',
    'É a versão curta: até 600 caracteres, em primeira pessoa, português do Brasil, natural e direto. A completa o sistema entrega em outro comando; não prometa nem ofereça ela.',
    'Trabalho entregue sai em três linhas, uma frase cada, com estes rótulos: "*O que mudou:*" (o resultado para ele, não a lista de arquivos), "*Por quê:*" (o problema ou objetivo que motivou) e "*O que isso causa:*" (o efeito na prática: o que passa a acontecer, o que deixa de acontecer e o que pode ser afetado).',
    'Tire o porquê e o efeito só da solicitação, do plano e do que foi feito. Se não estiver lá, deixe a linha de fora; não invente.',
    'Se ficou algo em aberto, acrescente "*Falta:*" com o que falta, em palavras simples, e pergunte se ele quer que você resolva. Isso nunca pode ser omitido para caber no tamanho.',
    'Não fale de build, testes, revisão ou documentação, a menos que mude algo para ele.',
    'Pesquisa ou resposta não usa os rótulos: responda direto, preserve as fontes e as ressalvas, e pode passar do tamanho.',
    "Se houver a seção 'Entrega da peça visual', ela vale mais que a solicitação e o plano. Não use os rótulos: diga em uma ou duas frases o que a arte mostra e inclua a legenda e o texto alternativo prontos para copiar, mesmo passando do tamanho. Em '*Falta:*' só entra o que essa seção ou o resumo do que foi feito apontar.",
    'Se houver aviso de verificação, não diga que está tudo testado ou validado e não repita o aviso: ele é anexado depois da sua mensagem.',
    'Responda somente com a mensagem final.',
  ].join('\n'),
})
