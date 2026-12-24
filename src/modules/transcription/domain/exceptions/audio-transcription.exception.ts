import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { DomainException } from '../../../../shared/domain/exceptions/domain.exception.js'
import { AudioTranscriptionFailureEnum } from '../enums/audio-transcription-failure.enum.js'

const FAILURE_STATUSES: Record<AudioTranscriptionFailureEnum, ExceptionStatusEnum> = {
  [AudioTranscriptionFailureEnum.EMPTY_AUDIO]: ExceptionStatusEnum.BAD_REQUEST,
  [AudioTranscriptionFailureEnum.TOO_LARGE]: ExceptionStatusEnum.UNPROCESSABLE,
  [AudioTranscriptionFailureEnum.INVALID_AUDIO]: ExceptionStatusEnum.UNPROCESSABLE,
  [AudioTranscriptionFailureEnum.EMPTY_TRANSCRIPT]: ExceptionStatusEnum.UNPROCESSABLE,
  [AudioTranscriptionFailureEnum.UNAVAILABLE]: ExceptionStatusEnum.INTERNAL,
  [AudioTranscriptionFailureEnum.TIMEOUT]: ExceptionStatusEnum.INTERNAL,
}

// O detalhe é só o motivo: nunca carrega a saída das ferramentas, que pode conter o texto falado.
export class AudioTranscriptionException extends DomainException {
  constructor(readonly reason: AudioTranscriptionFailureEnum) {
    super('transcribe-audio', 'audio transcription failed', `audio transcription failed: ${reason}`, FAILURE_STATUSES[reason])
  }
}
