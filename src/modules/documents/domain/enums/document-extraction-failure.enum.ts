export enum DocumentExtractionFailureEnum {
  UNSUPPORTED = 'unsupported',
  TOO_LARGE = 'too_large',
  TOO_LONG = 'too_long',
  INVALID = 'invalid',
  // PDF só de imagem: não há texto para ler.
  NO_TEXT = 'no_text',
  UNAVAILABLE = 'unavailable',
}
