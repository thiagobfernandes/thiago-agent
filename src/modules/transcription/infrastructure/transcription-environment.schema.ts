import Joi from 'joi'

export type TranscriptionEnvironmentType = {
  FFMPEG_PATH: string
  WHISPER_CLI_PATH: string
  WHISPER_MODEL_PATH: string
  AUDIO_TRANSCRIPTION_LANGUAGE: string
  AUDIO_TRANSCRIPTION_MAX_BYTES: number
  AUDIO_TRANSCRIPTION_TIMEOUT_MS: number
}

export const TranscriptionEnvironmentSchema = Joi.object<TranscriptionEnvironmentType>({
  FFMPEG_PATH: Joi.string().empty('').default('ffmpeg'),
  WHISPER_CLI_PATH: Joi.string().empty('').default('whisper-cli'),
  WHISPER_MODEL_PATH: Joi.string().empty('').default('models/ggml-small.bin'),
  AUDIO_TRANSCRIPTION_LANGUAGE: Joi.string().empty('').default('pt'),
  AUDIO_TRANSCRIPTION_MAX_BYTES: Joi.number().integer().positive().empty('').default(16 * 1024 * 1024),
  AUDIO_TRANSCRIPTION_TIMEOUT_MS: Joi.number().integer().positive().empty('').default(120000),
})
