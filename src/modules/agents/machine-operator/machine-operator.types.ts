import type { ConversationTurnType } from '../conversational/conversational.types.js'

export type MachineOperatorInputType = {
  // Pedido completo montado pelo James, com o que importa do histórico.
  instruction: string
  // Mensagem do dono como chegou: vale mais que o resumo do James.
  originalMessage: string
  history: ConversationTurnType[]
}
