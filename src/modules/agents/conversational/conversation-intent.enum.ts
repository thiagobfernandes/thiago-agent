// Intenções do anexo B do roadmap. O James sugere; quem decide o efeito é o backend (resolveConversationDecision e os casos de uso).
export enum ConversationIntentEnum {
  CHAT = 'chat',
  QUESTION = 'question',
  IDEA = 'idea',
  STATUS = 'status',
  REQUEST = 'request',
  REFINE = 'refine',
  APPROVE = 'approve',
  CANCEL = 'cancel',
  PREFERENCE = 'preference',
  MEMORY = 'memory',
  RESUME = 'resume',
  DEPLOY = 'deploy',
  ANSWER = 'answer',
  CONSULT = 'consult',
  RESTART = 'restart',
  MACHINE = 'machine',
}
