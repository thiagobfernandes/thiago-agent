import { shortenText } from '../../../../shared/application/text.shortener.js'
import { MACHINE_OPERATOR_NAME } from '../../../agents/index.js'
import type { MachineOperationType } from '../../domain/types/machine-operation.type.js'

export const MACHINE_TIMEOUT_REPLY = 'Parei o Hermes porque passou de 12 minutos. Parte do pedido pode ter sido feita. Quer que ele confira o que ficou pronto?'
export const MACHINE_FAILED_REPLY = 'O Hermes parou por um erro no meio do pedido. Parte dele pode ter sido feita. Quer que ele confira antes de repetir?'
export const MACHINE_BUSY_REPLY = 'O Hermes ainda está em outro pedido, então não executei nada deste. Me manda de novo daqui a pouco.'
export const MACHINE_REPEATED_REPLY =
  'Esse pedido já tinha começado e foi interrompido. Parte dele pode ter sido feita, então não rodei de novo. Quer que o Hermes confira o que ficou pronto?'

const APPROVAL_REASON_LIMIT = 200

const APPROVAL_OPENING = `O ${MACHINE_OPERATOR_NAME} só roda isto com o seu sim`

export function isMachineApprovalQuestion(question: string): boolean {
  return question.startsWith(APPROVAL_OPENING)
}

// Montada do que foi pedido, nunca do texto livre do agente: o "sim" vale para estes comandos, letra por letra.
// Sem marcador de lista nem "Opção A": o interpretador de respostas os leria como alternativas e recusaria um "sim".
export function buildMachineApprovalQuestion({ requestedBy, reason, commands }: Pick<MachineOperationType, 'requestedBy' | 'reason' | 'commands'>): string {
  return [
    `${APPROVAL_OPENING} (pedido do ${requestedBy}).`,
    ...commands.map((command) => `$ ${command}`),
    `Motivo: ${normalizeReason(reason)}`,
    'Nada foi executado. Responde sim ou não.',
  ].join('\n')
}

function normalizeReason(reason: string): string {
  const plainReason = reason
    .replace(/[•*_`]/g, '')
    .replace(/\bop[cç][aã]o\s+(?=[A-Z\d])/gi, '')
    .replace(/\b([A-Z])\)/g, '$1')
    .replace(/\s+/g, ' ')
  return shortenText(plainReason, APPROVAL_REASON_LIMIT)
}
