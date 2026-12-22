// Lápide do que foi esquecido: guarda só a impressão digital, nunca o conteúdo.
export enum MemoryTombstoneKindEnum {
  // Mensagem fora do contexto dos agentes (histórico do James e resumos); continua no histórico operacional.
  MESSAGE = 'message',
  // Assunto e enunciado esquecidos num escopo: o resumo não reimporta o mesmo fato.
  FACT = 'fact',
}
