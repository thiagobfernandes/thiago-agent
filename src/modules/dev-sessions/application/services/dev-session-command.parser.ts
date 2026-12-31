import { DevSessionCommandEnum } from '../../domain/enums/dev-session-command.enum.js'

export type DevSessionCommandType = { kind: DevSessionCommandEnum; project?: string; instruction?: string }

const SESSION = 'sess[aã]o(?:\\s+(?:de\\s+)?(?:dev|desenvolvimento))?'
const PROJECT = '(?:no|na|em|do|da|de|pro|pra)\\s+(?:projeto\\s+)?([^,:;\\n]+?)'
const INSTRUCTION = '(?:\\s*[,:;\\n]\\s*([\\s\\S]+))?'
const END = '\\s*[.!]*\\s*$'

const OPEN = new RegExp(`^\\s*(?:abre|abra|abrir|inicia|inicie|come[cç]a)\\s+(?:uma\\s+)?${SESSION}\\s+${PROJECT}${INSTRUCTION}${END}`, 'i')
const RESUME = new RegExp(`^\\s*(?:retoma|retome|reabre|reabra|continua|continue)\\s+a?\\s*${SESSION}(?:\\s+${PROJECT})?${INSTRUCTION}${END}`, 'i')
const CLOSE = new RegExp(`^\\s*(?:fecha|feche|encerra|encerre|finaliza)\\s+a?\\s*${SESSION}${END}`, 'i')
const STOP = new RegExp(`^\\s*(?:para|pare|p[aá]ra|stop|interrompe|interrompa)(?:\\s+a?\\s*${SESSION})?${END}`, 'i')
const STATUS = new RegExp(`^\\s*(?:status|como\\s+est[aá])\\s+d?a\\s+${SESSION}\\s*\\??${END}`, 'i')

// Mensagens que continuam sendo do James com uma sessão aberta: chamado pelo nome ou comando com código de demanda.
const ASSISTANT_NAME_CALL = /^\s*james\b/i
const DEMAND_COMMAND = /^\s*(?:aprovo|aprova|cancela|cancele|retoma|retome|status|hist[oó]rico|detalhes|sobe)\s+(?:d?[aeo]\s+)?[A-Z][A-Z0-9]{1,5}-\d+\b/i
const DEMAND_NOTICE = /\[[A-Z][A-Z0-9]{1,5}-\d+\]/

export function parseDevSessionCommand(text: string): DevSessionCommandType | undefined {
  const openMatch = OPEN.exec(text)
  if (openMatch) return { kind: DevSessionCommandEnum.OPEN, project: openMatch[1].trim(), instruction: openMatch[2]?.trim() }
  const resumeMatch = RESUME.exec(text)
  if (resumeMatch) return { kind: DevSessionCommandEnum.RESUME, project: resumeMatch[1]?.trim(), instruction: resumeMatch[2]?.trim() }
  if (CLOSE.test(text)) return { kind: DevSessionCommandEnum.CLOSE }
  if (STOP.test(text)) return { kind: DevSessionCommandEnum.STOP }
  if (STATUS.test(text)) return { kind: DevSessionCommandEnum.STATUS }
  return undefined
}

export function isForAssistant(text: string, quotedText?: string): boolean {
  return ASSISTANT_NAME_CALL.test(text) || DEMAND_COMMAND.test(text) || DEMAND_NOTICE.test(quotedText ?? '')
}
