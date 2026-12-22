export enum InboundEventStatusEnum {
  PROCESSING = 'processing',
  // Resposta gravada no histórico, na mesma transação deste estado; falta confirmar o envio.
  REPLIED = 'replied',
  SENT = 'sent',
  // Falhou antes de gravar a resposta: uma reentrega pode processar de novo.
  FAILED = 'failed',
}
