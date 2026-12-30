import { normalizeRequest } from '../../../../shared/agent-kit/domain/operation-policy.js'
import { CostDimensionEnum } from '../../../execution-health/index.js'

const TASK_CODE = /\b([A-Z][A-Z0-9]{1,5}-\d{3,})\b/i
const MAX_COMMAND_LENGTH = 120
// Pedido para mexer no recurso (implementar, corrigir) não é consulta.
const CHANGE_REQUEST = /\b(?:implement|cri[ae]|corrij|adicion|desenvolv|planej|mud[ae]|alter|remov|refator|document|sig[ao]\b)/
// "detalhes ORB-045", "me manda os detalhes", "plano completo da ORB-045". A frase inteira, para não engolir uma pergunta sobre detalhes de outra coisa.
const DETAILS_REQUEST =
  /^(?:(?:me )?(?:manda|mostra|mostre|envia|ve|da) |quero (?:ver )?|ver )?(?:(?:os|mais) )?(?:detalhes?|(?:o )?plano completo|(?:a )?versao completa)(?: (?:d[aeo] )?(?:tarefa |demanda )?[a-z][a-z0-9]{1,5}-\d{3,})?[.! ]*$/
// O convite que acompanha toda mensagem curta: "detalhes" sozinho vale para a tarefa que está na tela.
const OFFERED_DETAILS = /\*detalhes ([A-Z][A-Z0-9]{1,5}-\d{3,})\*/
const DIMENSIONS: [RegExp, CostDimensionEnum][] = [
  [/\bpor (?:tarefa|task)/, CostDimensionEnum.TASK],
  [/\bpor (?:demanda|roadmap)/, CostDimensionEnum.DEMAND],
  [/\bpor modelo/, CostDimensionEnum.MODEL],
  [/\bpor (?:provedor|provider)/, CostDimensionEnum.PROVIDER],
  [/\bpor conta/, CostDimensionEnum.ACCOUNT],
  [/\bpor operacao/, CostDimensionEnum.OPERATION],
]

export type OperationalCommandType =
  | { kind: 'task_diagnosis'; code?: string }
  | { kind: 'task_details'; code?: string }
  | { kind: 'active_agents' | 'pending_decisions' | 'without_progress' | 'system_health' | 'argos_reviews' | 'autonomous_actions' | 'night_report' }
  | { kind: 'consumption'; code?: string; days: number; dimension?: CostDimensionEnum }

// Consulta operacional completa e curta, só leitura. Texto livre continua com o James, que tem as mesmas consultas como ferramenta.
export function parseOperationalCommand(text: string, lastAssistantText?: string): OperationalCommandType | undefined {
  const request = normalizeRequest(text)
  if (text.trim().length > MAX_COMMAND_LENGTH || text.includes('\n') || CHANGE_REQUEST.test(request)) return undefined
  const code = TASK_CODE.exec(text)?.[1].toUpperCase()
  if (DETAILS_REQUEST.test(request)) return { kind: 'task_details', code: code ?? OFFERED_DETAILS.exec(lastAssistantText ?? '')?.[1] }
  if (/\bdiagnostic/.test(request) || (/\bpor ?que\b/.test(request) && /\b(?:demora|parad|travad|nao and|nao termin)/.test(request)))
    return code || /\b(?:tarefa|demanda|execucao|isso|essa)\b/.test(request) ? { kind: 'task_diagnosis', code } : undefined
  if (/\b(?:consumo|gasto|quanto (?:gast|custou|consum))/.test(request)) return parseConsumption(request, code)
  if (code) return undefined
  if (/\bargos\b/.test(request) && /\b(?:intervenc|revis|avaliac|ultim)/.test(request)) return { kind: 'argos_reviews' }
  if (/\bagentes?\b.*\b(?:ativ|rodando|trabalhando)/.test(request)) return { kind: 'active_agents' }
  if (/\b(?:decis|pergunt)\w+\b.*\b(?:pendente|abert|esperando)/.test(request)) return { kind: 'pending_decisions' }
  if (/\b(?:tarefas?|demandas?|execucoes)\b.*\b(?:sem progresso|sem avanc|travad)/.test(request)) return { kind: 'without_progress' }
  if (/\bsem (?:a )?minha (?:intervencao|ajuda)\b/.test(request)) return { kind: 'autonomous_actions' }
  if (/\brelatorio da (?:madrugada|noite)\b|\bo que (?:aconteceu|rolou) (?:de|na|nessa) (?:madrugada|noite)\b/.test(request)) return { kind: 'night_report' }
  if (/\bsaude do (?:sistema|app)\b/.test(request)) return { kind: 'system_health' }
  return undefined
}

function parseConsumption(request: string, code: string | undefined): OperationalCommandType | undefined {
  if (code) return { kind: 'consumption', code, days: 0 }
  const days = /\b(?:mes|30 dias)\b/.test(request) ? 30 : /\b(?:semana|7 dias)\b/.test(request) ? 7 : 1
  const dimension = DIMENSIONS.find(([pattern]) => pattern.test(request))?.[1]
  // "consumo de memória do servidor" não é daqui: exige período, dimensão ou token.
  if (days === 1 && !dimension && !/\b(?:hoje|dia|tokens?)\b/.test(request)) return undefined
  return { kind: 'consumption', days, dimension }
}
