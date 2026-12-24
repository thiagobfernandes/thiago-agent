import { Logger } from '@nestjs/common'
import { ExceptionStatusEnum } from '../../../../shared/domain/enums/exception-status.enum.js'
import { LogEventEnum } from '../../../../shared/observability/logger/log-event.enum.js'
import { AudioTranscriptionFailureEnum } from '../../domain/enums/audio-transcription-failure.enum.js'
import { AudioTranscriptionException } from '../../domain/exceptions/audio-transcription.exception.js'
import { AudioTranscriberPort } from '../../domain/ports/audio-transcriber.port.js'
import { TranscribeAudioUseCase } from './transcribe-audio.use-case.js'

const TRANSCRIPT = 'lembra de pagar o boleto amanhã'
const MAX_AUDIO_BYTES = 10

function buildUseCase(transcribe: AudioTranscriberPort['transcribe'] = async () => TRANSCRIPT) {
  const audioTranscriber = { maxAudioBytes: MAX_AUDIO_BYTES, transcribe: vi.fn(transcribe) } satisfies AudioTranscriberPort
  return { audioTranscriber, transcribeAudioUseCase: new TranscribeAudioUseCase(audioTranscriber) }
}

describe('TranscribeAudioUseCase', () => {
  let logSpy: ReturnType<typeof vi.spyOn>
  let warnSpy: ReturnType<typeof vi.spyOn>
  let errorSpy: ReturnType<typeof vi.spyOn>

  function collectLoggedArguments(): unknown[] {
    return [logSpy, warnSpy, errorSpy].flatMap((spy) => spy.mock.calls.flat())
  }

  beforeEach(() => {
    logSpy = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined)
    warnSpy = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined)
    errorSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should return the trimmed transcript when the transcriber succeeds', async () => {
    // Arrange
    const { audioTranscriber, transcribeAudioUseCase } = buildUseCase(async () => `  ${TRANSCRIPT}\n`)
    const audio = Buffer.from('audio')

    // Act
    const audioTranscriptionOutputDTO = await transcribeAudioUseCase.execute({ audio, mimetype: 'audio/ogg; codecs=opus' })

    // Assert
    expect(audioTranscriptionOutputDTO).toEqual({ text: TRANSCRIPT })
    expect(audioTranscriber.transcribe).toHaveBeenCalledExactlyOnceWith(audio, 'audio/ogg; codecs=opus')
  })

  it('should log only metadata and never the transcript when the transcriber succeeds', async () => {
    const { transcribeAudioUseCase } = buildUseCase()

    await transcribeAudioUseCase.execute({ audio: Buffer.from('audio'), mimetype: 'audio/ogg' })

    expect(logSpy).toHaveBeenCalledExactlyOnceWith({
      event: LogEventEnum.AUDIO_TRANSCRIPTION_FINISHED,
      durationMs: expect.any(Number),
      bytes: 5,
      mimetype: 'audio/ogg',
    })
    expect(JSON.stringify(collectLoggedArguments())).not.toContain(TRANSCRIPT)
  })

  it('should fail with EMPTY_AUDIO without calling the transcriber when the audio is empty', async () => {
    const { audioTranscriber, transcribeAudioUseCase } = buildUseCase()

    const execution = transcribeAudioUseCase.execute({ audio: Buffer.alloc(0) })

    await expect(execution).rejects.toMatchObject({ reason: AudioTranscriptionFailureEnum.EMPTY_AUDIO, status: ExceptionStatusEnum.BAD_REQUEST })
    expect(audioTranscriber.transcribe).not.toHaveBeenCalled()
  })

  it('should fail with TOO_LARGE without calling the transcriber when the audio is one byte above the limit', async () => {
    const { audioTranscriber, transcribeAudioUseCase } = buildUseCase()

    const execution = transcribeAudioUseCase.execute({ audio: Buffer.alloc(MAX_AUDIO_BYTES + 1) })

    await expect(execution).rejects.toMatchObject({ reason: AudioTranscriptionFailureEnum.TOO_LARGE, status: ExceptionStatusEnum.UNPROCESSABLE })
    expect(audioTranscriber.transcribe).not.toHaveBeenCalled()
  })

  it('should transcribe when the audio is exactly at the limit', async () => {
    const { transcribeAudioUseCase } = buildUseCase()

    const audioTranscriptionOutputDTO = await transcribeAudioUseCase.execute({ audio: Buffer.alloc(MAX_AUDIO_BYTES) })

    expect(audioTranscriptionOutputDTO.text).toBe(TRANSCRIPT)
  })

  it('should fail with EMPTY_TRANSCRIPT when the transcriber returns only blanks', async () => {
    const { transcribeAudioUseCase } = buildUseCase(async () => ' \n ')

    const execution = transcribeAudioUseCase.execute({ audio: Buffer.from('audio') })

    await expect(execution).rejects.toMatchObject({ reason: AudioTranscriptionFailureEnum.EMPTY_TRANSCRIPT })
  })

  it('should rethrow the reason and log a warning when the transcriber reports an invalid audio', async () => {
    const { transcribeAudioUseCase } = buildUseCase(async () => {
      throw new AudioTranscriptionException(AudioTranscriptionFailureEnum.INVALID_AUDIO)
    })

    const execution = transcribeAudioUseCase.execute({ audio: Buffer.from('audio'), mimetype: 'audio/ogg' })

    await expect(execution).rejects.toBeInstanceOf(AudioTranscriptionException)
    await expect(execution).rejects.toMatchObject({ reason: AudioTranscriptionFailureEnum.INVALID_AUDIO })
    expect(warnSpy).toHaveBeenCalledWith({
      event: LogEventEnum.AUDIO_TRANSCRIPTION_FAILED,
      reason: AudioTranscriptionFailureEnum.INVALID_AUDIO,
      durationMs: expect.any(Number),
      bytes: 5,
      mimetype: 'audio/ogg',
    })
  })

  it('should fail with UNAVAILABLE and log an error without the original message when the transcriber throws an unexpected error', async () => {
    const { transcribeAudioUseCase } = buildUseCase(async () => {
      throw new Error(`whisper crashed: ${TRANSCRIPT}`)
    })

    const execution = transcribeAudioUseCase.execute({ audio: Buffer.from('audio') })

    await expect(execution).rejects.toMatchObject({ reason: AudioTranscriptionFailureEnum.UNAVAILABLE, status: ExceptionStatusEnum.INTERNAL })
    expect(errorSpy).toHaveBeenCalledOnce()
    expect(JSON.stringify(collectLoggedArguments())).not.toContain(TRANSCRIPT)
  })
})
