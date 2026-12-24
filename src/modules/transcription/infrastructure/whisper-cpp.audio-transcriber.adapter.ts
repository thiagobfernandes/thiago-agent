import { execFile } from 'node:child_process'
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { Injectable } from '@nestjs/common'
import { createEnvironment } from '../../../shared/infrastructure/configuration/environment.configuration.js'
import { AudioTranscriptionFailureEnum } from '../domain/enums/audio-transcription-failure.enum.js'
import { AudioTranscriptionException } from '../domain/exceptions/audio-transcription.exception.js'
import { AudioTranscriberPort } from '../domain/ports/audio-transcriber.port.js'
import { TranscriptionEnvironmentSchema } from './transcription-environment.schema.js'

const execFileAsync = promisify(execFile)

const TEMPORARY_DIR_PREFIX = 'nous-audio-'
const TOOL_MAX_BUFFER_BYTES = 1024 * 1024
const BLANK_AUDIO_MARKER = /\[BLANK_AUDIO\]/g

type ExecFileErrorType = Error & { code?: string | number; killed?: boolean; signal?: string }

// whisper.cpp roda em CPU, offline: o áudio nunca sai da máquina. O ffmpeg converte qualquer formato do WhatsApp
// (ogg/opus, mp3, m4a) para o WAV mono 16 kHz que o whisper espera. Tudo via execFile, sem shell.
@Injectable()
export class WhisperCppAudioTranscriberAdapter extends AudioTranscriberPort {
  private readonly environment = createEnvironment(TranscriptionEnvironmentSchema)
  readonly maxAudioBytes = this.environment.AUDIO_TRANSCRIPTION_MAX_BYTES

  // O diretório temporário sai no finally: em sucesso, erro ou timeout não sobra áudio no disco.
  async transcribe(audio: Buffer): Promise<string> {
    const modelPath = path.resolve(process.cwd(), this.environment.WHISPER_MODEL_PATH)
    await access(modelPath).catch(() => {
      throw new AudioTranscriptionException(AudioTranscriptionFailureEnum.UNAVAILABLE)
    })
    const workDir = await mkdtemp(path.join(os.tmpdir(), TEMPORARY_DIR_PREFIX))
    try {
      const inputPath = path.join(workDir, 'input')
      const wavPath = path.join(workDir, 'audio.wav')
      const outputBasePath = path.join(workDir, 'transcript')
      await writeFile(inputPath, audio)
      await this.runTool(this.environment.FFMPEG_PATH, buildFfmpegArgs(inputPath, wavPath), AudioTranscriptionFailureEnum.INVALID_AUDIO)
      await this.runTool(this.environment.WHISPER_CLI_PATH, this.buildWhisperArgs(modelPath, wavPath, outputBasePath), AudioTranscriptionFailureEnum.UNAVAILABLE)
      const transcript = await readFile(`${outputBasePath}.txt`, 'utf8')
      return transcript.replace(BLANK_AUDIO_MARKER, '').trim()
    } finally {
      await rm(workDir, { recursive: true, force: true })
    }
  }

  private buildWhisperArgs(modelPath: string, wavPath: string, outputBasePath: string): string[] {
    return ['-m', modelPath, '-f', wavPath, '-l', this.environment.AUDIO_TRANSCRIPTION_LANGUAGE, '-nt', '-np', '-otxt', '-of', outputBasePath]
  }

  // A saída da ferramenta não é repassada: só o motivo sobe.
  private async runTool(toolPath: string, args: string[], exitFailureReason: AudioTranscriptionFailureEnum): Promise<void> {
    try {
      await execFileAsync(toolPath, args, { timeout: this.environment.AUDIO_TRANSCRIPTION_TIMEOUT_MS, maxBuffer: TOOL_MAX_BUFFER_BYTES })
    } catch (error) {
      throw new AudioTranscriptionException(mapToolFailure(error as ExecFileErrorType, exitFailureReason))
    }
  }
}

function buildFfmpegArgs(inputPath: string, wavPath: string): string[] {
  return ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', inputPath, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wavPath]
}

function mapToolFailure(execFileError: ExecFileErrorType, exitFailureReason: AudioTranscriptionFailureEnum): AudioTranscriptionFailureEnum {
  if (execFileError.killed) return AudioTranscriptionFailureEnum.TIMEOUT
  if (typeof execFileError.code === 'number') return exitFailureReason
  return AudioTranscriptionFailureEnum.UNAVAILABLE
}
