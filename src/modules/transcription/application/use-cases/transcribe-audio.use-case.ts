import { Injectable, Logger } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { AudioTranscriptionFailureEnum } from '../../domain/enums/audio-transcription-failure.enum.js'
import { AudioTranscriptionException } from '../../domain/exceptions/audio-transcription.exception.js'
import { AudioTranscriberPort } from '../../domain/ports/audio-transcriber.port.js'
import type { AudioTranscriptionOutputDTO } from '../dtos/audio-transcription-output.dto.js'
import type { TranscribeAudioDTO } from '../dtos/transcribe-audio.dto.js'

type AudioMetadataType = { bytes: number; mimetype?: string }

@Injectable()
export class TranscribeAudioUseCase implements UseCasePort<TranscribeAudioDTO, AudioTranscriptionOutputDTO> {
  private readonly logger = new Logger(TranscribeAudioUseCase.name)

  constructor(private readonly audioTranscriber: AudioTranscriberPort) {}

  // O log leva só metadados: o áudio e o texto transcrito são conteúdo do usuário.
  async execute(transcribeAudioDTO: TranscribeAudioDTO): Promise<AudioTranscriptionOutputDTO> {
    const startedAt = Date.now()
    const audioMetadata = { bytes: transcribeAudioDTO.audio.length, mimetype: transcribeAudioDTO.mimetype }
    try {
      const text = await this.transcribeOrFail(transcribeAudioDTO)
      this.logger.log({ event: LogEventEnum.AUDIO_TRANSCRIPTION_FINISHED, durationMs: Date.now() - startedAt, ...audioMetadata })
      return { text }
    } catch (error) {
      throw this.logFailure(error, Date.now() - startedAt, audioMetadata)
    }
  }

  private async transcribeOrFail(transcribeAudioDTO: TranscribeAudioDTO): Promise<string> {
    if (transcribeAudioDTO.audio.length === 0) throw new AudioTranscriptionException(AudioTranscriptionFailureEnum.EMPTY_AUDIO)
    if (transcribeAudioDTO.audio.length > this.audioTranscriber.maxAudioBytes) {
      throw new AudioTranscriptionException(AudioTranscriptionFailureEnum.TOO_LARGE)
    }
    const text = (await this.audioTranscriber.transcribe(transcribeAudioDTO.audio, transcribeAudioDTO.mimetype)).trim()
    if (!text) throw new AudioTranscriptionException(AudioTranscriptionFailureEnum.EMPTY_TRANSCRIPT)
    return text
  }

  // Erro inesperado não vai inteiro para o log: a mensagem pode trazer saída da ferramenta com o texto falado.
  private logFailure(error: unknown, durationMs: number, audioMetadata: AudioMetadataType): AudioTranscriptionException {
    if (error instanceof AudioTranscriptionException) {
      this.logger.warn({ event: LogEventEnum.AUDIO_TRANSCRIPTION_FAILED, reason: error.reason, durationMs, ...audioMetadata })
      return error
    }
    const reason = AudioTranscriptionFailureEnum.UNAVAILABLE
    this.logger.error({ event: LogEventEnum.AUDIO_TRANSCRIPTION_FAILED, reason, errorName: (error as Error)?.name, durationMs, ...audioMetadata })
    return new AudioTranscriptionException(reason)
  }
}
