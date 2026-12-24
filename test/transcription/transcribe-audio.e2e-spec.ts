import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Logger } from '@nestjs/common'
import { TranscribeAudioUseCase } from '../../src/modules/transcription/application/use-cases/transcribe-audio.use-case.js'
import { AudioTranscriptionFailureEnum } from '../../src/modules/transcription/domain/enums/audio-transcription-failure.enum.js'
import { WhisperCppAudioTranscriberAdapter } from '../../src/modules/transcription/infrastructure/whisper-cpp.audio-transcriber.adapter.js'

// Roda com as ferramentas reais da máquina; sem whisper-cli, modelo, ffmpeg ou espeak-ng o teste fica pulado.
const WHISPER_CLI_PATH = process.env.WHISPER_CLI_PATH || 'whisper-cli'
const WHISPER_MODEL_PATH = path.resolve(process.cwd(), process.env.WHISPER_MODEL_PATH || 'models/ggml-small.bin')
const FFMPEG_PATH = process.env.FFMPEG_PATH || 'ffmpeg'
const SPOKEN_SENTENCE = 'bom dia, lembra de comprar pão amanhã'

function isToolAvailable(toolPath: string, versionArg: string): boolean {
  return !spawnSync(toolPath, [versionArg], { stdio: 'ignore' }).error
}

const toolsAvailable =
  isToolAvailable(WHISPER_CLI_PATH, '--help') && existsSync(WHISPER_MODEL_PATH) && isToolAvailable(FFMPEG_PATH, '-version') && isToolAvailable('espeak-ng', '--version')

function listLeftoverAudioDirs(): string[] {
  return readdirSync(os.tmpdir()).filter((entry) => entry.startsWith('nous-audio-'))
}

describe.skipIf(!toolsAvailable)('TranscribeAudioUseCase with whisper.cpp (real audio)', () => {
  let fixtureDir: string
  let voiceNote: Buffer

  beforeAll(() => {
    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined)
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined)
    fixtureDir = mkdtempSync(path.join(os.tmpdir(), 'transcription-e2e-'))
    const wavPath = path.join(fixtureDir, 'speech.wav')
    const oggPath = path.join(fixtureDir, 'speech.ogg')
    execFileSync('espeak-ng', ['-v', 'pt-br', '-w', wavPath, SPOKEN_SENTENCE])
    execFileSync(FFMPEG_PATH, ['-nostdin', '-loglevel', 'error', '-y', '-i', wavPath, '-c:a', 'libopus', oggPath])
    voiceNote = readFileSync(oggPath)
  })

  afterAll(() => {
    rmSync(fixtureDir, { recursive: true, force: true })
    vi.restoreAllMocks()
  })

  function buildUseCase(): TranscribeAudioUseCase {
    return new TranscribeAudioUseCase(new WhisperCppAudioTranscriberAdapter())
  }

  it('should transcribe a portuguese voice note when the audio is valid', async () => {
    const leftoverBefore = listLeftoverAudioDirs()

    const audioTranscriptionOutputDTO = await buildUseCase().execute({ audio: voiceNote, mimetype: 'audio/ogg; codecs=opus' })

    expect(audioTranscriptionOutputDTO.text.toLowerCase()).toMatch(/comprar|pão|amanhã/)
    expect(listLeftoverAudioDirs()).toEqual(leftoverBefore)
  }, 180000)

  it('should fail with INVALID_AUDIO when the bytes are not an audio', async () => {
    const leftoverBefore = listLeftoverAudioDirs()

    const execution = buildUseCase().execute({ audio: Buffer.from(Array.from({ length: 4096 }, (_value, index) => (index * 7919) % 256)) })

    await expect(execution).rejects.toMatchObject({ reason: AudioTranscriptionFailureEnum.INVALID_AUDIO })
    expect(listLeftoverAudioDirs()).toEqual(leftoverBefore)
  }, 60000)
})
