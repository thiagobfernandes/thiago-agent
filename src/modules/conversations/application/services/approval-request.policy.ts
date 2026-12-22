import type { ConversationMessageEntity } from '../../domain/entities/conversation-message.entity.js'

// Frases que pedem a aprovação do plano: o fim do plano do Atlas ("é só falar “pode seguir”"), o "posso seguir?" do plano do
// James e a confirmação curta abaixo.
const APPROVAL_REQUEST = /\b(?:pode|posso|podemos) (?:seguir|come[cç]ar|executar|implementar|mandar)\b|\baprovo [A-Z][A-Z0-9]{1,5}-\d{3,}/i

// "Sim" e "pode seguir" sem código só valem para o pedido de aprovação ainda vigente: a última mensagem do James é o plano, um
// pedido de aprovação ou algo que não deixou outra pergunta aberta. Um "sim" para "quer ver um resumo?" não aprova (C29).
// Sem nenhuma mensagem do James no histórico recente (muitas mensagens depois), vale o plano pendente, que não mudou (C28).
export function isApprovalRequestOpen(recentMessages: ConversationMessageEntity[], pendingPlan?: string): boolean {
  if (!pendingPlan) return false
  const lastAssistantMessage = recentMessages.filter((message) => !message.isFromRequester()).at(-1)
  if (!lastAssistantMessage || lastAssistantMessage.text === pendingPlan || APPROVAL_REQUEST.test(lastAssistantMessage.text)) return true
  return !endsWithQuestion(lastAssistantMessage.text)
}

export function buildApprovalConfirmationReply(pendingProjectCode?: string): string {
  const target = pendingProjectCode ? 'o plano ' + pendingProjectCode : 'o plano em discussão'
  return `Esse “sim” era pra aprovar ${target}? Se for, manda “pode seguir” que eu libero. Se era resposta à minha outra pergunta, nada foi aprovado.`
}

function endsWithQuestion(text: string): boolean {
  return /\?\s*\S{0,3}\s*$/u.test(text.trim())
}
