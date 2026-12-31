import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { StudioCommandEnum } from '../../domain/enums/studio-command.enum.js'

const TASK_CODE = /^[A-Z][A-Z0-9]{1,5}-\d{3,}$/

export type StudioCommandType = {
  command: StudioCommandEnum
  code?: string
  clientId?: string
  text?: string
}

// Os botões do Studio viram os mesmos comandos que o dono manda no WhatsApp: o Atlas e o registro de decisões
// os reconhecem sem modelo e aplicam as mesmas checagens (plano vigente, dono, pergunta aberta).
export function buildStudioCommandText({ command, code, text }: StudioCommandType): string {
  if (command === StudioCommandEnum.MESSAGE) {
    requireText(text)
    return text!
  }
  const taskCode = requireCode(code)
  if (command === StudioCommandEnum.APPROVE) return 'aprovo ' + taskCode
  if (command === StudioCommandEnum.CANCEL) return 'cancela ' + taskCode
  if (command === StudioCommandEnum.RESUME) return 'retoma ' + taskCode
  return 'responde ' + taskCode + ': ' + requireText(text)
}

function requireCode(code?: string): string {
  const taskCode = code?.trim().toUpperCase()
  if (!taskCode || !TASK_CODE.test(taskCode)) throw invalidCommand('task code is required, like NOUS-012')
  return taskCode
}

function requireText(text?: string): string {
  const trimmedText = text?.trim()
  if (!trimmedText) throw invalidCommand('text is required')
  return trimmedText
}

function invalidCommand(detail: string): DomainException {
  return new DomainException('send-studio-command', 'invalid command', detail, ExceptionStatusEnum.BAD_REQUEST)
}
