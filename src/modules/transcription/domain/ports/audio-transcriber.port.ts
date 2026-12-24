export abstract class AudioTranscriberPort {
  // Maior áudio (em bytes) que o transcritor aceita processar.
  abstract readonly maxAudioBytes: number
  // Falhas conhecidas saem como AudioTranscriptionException com o motivo.
  abstract transcribe(audio: Buffer, mimetype?: string): Promise<string>
}
