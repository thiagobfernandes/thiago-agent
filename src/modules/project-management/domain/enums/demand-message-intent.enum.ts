export enum DemandMessageIntentEnum {
  // Pergunta sobre a demanda: só leitura, sem replanejar.
  QUESTION = 'question',
  // Informação para constar: anexada à demanda, o plano não muda.
  NOTE = 'note',
  // Ajuste de escopo: nova revisão da mesma demanda (ou registro para depois, se já estiver em execução).
  ADJUSTMENT = 'adjustment',
  // "Não altere X": retira uma permissão; durante a execução bloqueia na hora os efeitos incompatíveis.
  WITHDRAWAL = 'withdrawal',
  // Objetivo novo explícito: segue o fluxo de demanda nova.
  NEW_REQUEST = 'new_request',
}
