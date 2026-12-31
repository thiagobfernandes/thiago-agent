import type { DevPermissionRequestType, DevQuestionType, DevTurnResultType } from '../../../../shared/agent-kit/application/ports/dev-session-runtime.port.js'
import { DevTurnOutcomeEnum } from '../../../../shared/agent-kit/domain/dev-turn-outcome.enum.js'
import type { DevSessionType } from '../../domain/types/dev-session.type.js'
import type { DevWorkspaceType } from '../../domain/types/dev-workspace.type.js'

const MAX_MESSAGE_LENGTH = 4000

export const NO_OPEN_SESSION_REPLY = 'Não tem sessão de dev aberta. Para abrir: "abre sessão no contexty".'
export const NO_SESSION_TO_RESUME_REPLY = 'Não achei sessão anterior para retomar. Para abrir uma nova: "abre sessão no contexty".'
export const NOTHING_RUNNING_REPLY = 'Não tem nada rodando na sessão agora.'
export const STOPPING_REPLY = 'Parando. O que já foi feito continua na pasta da sessão.'
export const QUEUED_REPLY = 'Anotado. Entro nisso assim que terminar o que estou fazendo. Para interromper agora, manda "para".'
export const RUNNING_ELSEWHERE_REPLY = 'A sessão aberta ainda está trabalhando. Manda "para" ou "fecha sessão" antes de trocar.'
export const RESTARTED_NOTICE = 'O NOUS reiniciou no meio da rodada anterior. Retomei a conversa, mas o último passo pode ter ficado pela metade.'
export const RESTARTED_PROMPT_NOTE = '[O processo reiniciou no meio da rodada anterior. Confira o estado dos arquivos antes de continuar.]\n\n'
export const OPEN_FAILED_REPLY = 'Não consegui preparar a sessão. O motivo ficou no log.'

export function buildOpenedReply(devSession: DevSessionType, devWorkspace: DevWorkspaceType): string {
  return [
    `*Sessão aberta: ${devSession.projectName}*`,
    devSession.branch ? `Ramo: \`${devSession.branch}\`` : 'A pasta não é um repositório git: vou trabalhar direto nela.',
    devWorkspace.branch && devWorkspace.uncommittedFiles
      ? `Atenção: a pasta principal tem ${devWorkspace.uncommittedFiles} arquivo(s) sem commit, que não entram aqui.`
      : '',
    'Agora suas mensagens vão direto para o Claude no projeto. Para falar com o James, comece com "James". Para sair, "fecha sessão".',
  ]
    .filter(Boolean)
    .join('\n')
}

export function buildResumedReply(devSession: DevSessionType): string {
  return `*Sessão retomada: ${devSession.projectName}*` + (devSession.branch ? `\nRamo: \`${devSession.branch}\`` : '') + '\nContinuo de onde paramos.'
}

export function buildAlreadyOpenReply(devSession: DevSessionType): string {
  return `A sessão no ${devSession.projectName} já está aberta. É só mandar o que precisa.`
}

export function buildClosedReply(devSession: DevSessionType, uncommittedFiles: number): string {
  return [
    `*Sessão fechada: ${devSession.projectName}*`,
    devSession.branch ? `O trabalho está no ramo \`${devSession.branch}\`, em ${devSession.workspacePath}` : `O trabalho está em ${devSession.workspacePath}`,
    uncommittedFiles ? `Ficaram ${uncommittedFiles} arquivo(s) sem commit.` : '',
    'Para voltar: "retoma sessão".',
  ]
    .filter(Boolean)
    .join('\n')
}

export function buildUnknownProjectReply(project: string, projectSlugs: string[]): string {
  return `Não achei o projeto "${project}". Tenho: ${projectSlugs.join(', ')}.`
}

export function buildUnavailableProjectReply(projectName: string, reason: string): string {
  return `Não dá para abrir sessão no ${projectName}: ${reason}.`
}

export function buildStatusReply(devSession: DevSessionType, activity?: { startedAt: number; toolCalls: number; lastTool?: string; waiting: boolean }): string {
  const place = `*Sessão: ${devSession.projectName}*` + (devSession.branch ? `\nRamo: \`${devSession.branch}\`` : '')
  if (!activity) return `${place}\nParada, esperando você.`
  if (activity.waiting) return `${place}\nEsperando a sua resposta à última pergunta.`
  return `${place}\n${buildProgressText(activity)}`
}

export function buildProgressText({ startedAt, toolCalls, lastTool }: { startedAt: number; toolCalls: number; lastTool?: string }): string {
  const minutes = Math.max(1, Math.round((Date.now() - startedAt) / 60_000))
  return `Trabalhando há ${minutes} min, ${toolCalls} ação(ões)` + (lastTool ? `, última: ${lastTool}.` : '.')
}

export function buildQuestionText({ question, options, multiSelect }: DevQuestionType): string {
  const optionLines = options.map(({ label, description }, index) => `${index + 1}. *${label}*` + (description ? `\n    ${description}` : ''))
  const instruction = multiSelect ? 'Responda com os números (ex: 1, 3) ou escreva.' : 'Responda com o número ou escreva.'
  return [`❓ ${question}`, optionLines.join('\n'), instruction].filter(Boolean).join('\n\n')
}

export function buildPermissionText({ toolName, summary, reason }: DevPermissionRequestType): string {
  return `🔐 Posso executar? (${toolName}${reason ? `, ${reason}` : ''})\n\n\`\`\`\n${summary}\n\`\`\`\n\nResponda "sim", ou diga o que fazer no lugar.`
}

export function buildTurnResultText({ outcome, text, resetsAt }: DevTurnResultType, discardedMessages: number): string {
  const texts: Record<DevTurnOutcomeEnum, string> = {
    [DevTurnOutcomeEnum.COMPLETED]: text?.trim() || 'Terminei.',
    [DevTurnOutcomeEnum.INTERRUPTED]: 'Parei.' + (discardedMessages ? ` Descartei ${discardedMessages} mensagem(ns) que estavam na fila.` : ''),
    [DevTurnOutcomeEnum.LIMIT_REACHED]: 'Parei no limite de custo desta rodada. Manda "continua" para eu seguir de onde estou.',
    [DevTurnOutcomeEnum.QUOTA_EXHAUSTED]: 'A cota do Claude acabou.' + (resetsAt ? ` Libera ${formatDateTime(resetsAt)}.` : '') + ' A sessão fica guardada.',
    [DevTurnOutcomeEnum.FAILED]: 'Deu um erro nesta rodada. A sessão continua aberta: manda "continua" para eu tentar de novo.',
  }
  return texts[outcome]
}

// Quebra em linha quando dá; bloco de código cortado no meio é fechado e reaberto.
export function splitMessage(text: string, limit = MAX_MESSAGE_LENGTH): string[] {
  const parts: string[] = []
  let rest = text
  while (rest.length > limit) {
    const lineBreak = rest.lastIndexOf('\n', limit)
    const cut = lineBreak > limit / 2 ? lineBreak : limit
    const part = rest.slice(0, cut)
    const insideCode = (part.match(/^\s*```/gm) ?? []).length % 2 === 1
    parts.push(insideCode ? part + '\n```' : part)
    rest = (insideCode ? '```\n' : '') + rest.slice(cut).replace(/^\n/, '')
  }
  return [...parts, rest]
}

function formatDateTime(date: Date): string {
  return date.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}
