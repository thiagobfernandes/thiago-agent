import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { AudioTranscriptionFailureEnum } from '../domain/enums/audio-transcription-failure.enum.js'
import { WhisperCppAudioTranscriberAdapter } from './whisper-cpp.audio-transcriber.adapter.js'

vi.mock('node:child_process', () => ({ execFile: vi.fn() }))

type ExecFileCallbackType = (error: unknown, result?: { stdout: string; stderr: string }) => void
type ExecFileStepType = (args: string[]) => unknown

const execFileMock = vi.mocked(execFile) as unknown as ReturnType<typeof vi.fn>

// Cada passo simula uma chamada (ffmpeg, depois whisper-cli): devolve um erro ou undefined para sucesso.
function mockExecFileSteps(...steps: ExecFileStepType[]): void {
  for (const step of steps) {
    execFileMock.mockImplementationOnce((_file: string, args: string[], _options: object, callback: ExecFileCallbackType) => {
      const error = step(args)
      setImmediate(() => (error ? callback(error) : callback(null, { stdout: '', stderr: '' })))
    })
  }
}

function argumentAfter(args: string[], flag: string): string {
  return args[args.indexOf(flag) + 1]
}

const ffmpegSucceeds: ExecFileStepType = () => undefined
const whisperWrites = (transcript: string): ExecFileStepType => (args) => writeFileSync(`${argumentAfter(args, '-of')}.txt`, transcript)

describe('WhisperCppAudioTranscriberAdapter', () => {
  let modelDir: string
  let modelPath: string

  beforeEach(() => {
    execFileMock.mockReset()
    modelDir = mkdtempSync(path.join(os.tmpdir(), 'whisper-model-spec-'))
    modelPath = path.join(modelDir, 'ggml-test.bin')
    writeFileSync(modelPath, 'model')
    vi.stubEnv('FFMPEG_PATH', 'ffmpeg-test')
    vi.stubEnv('WHISPER_CLI_PATH', 'whisper-cli-test')
    vi.stubEnv('WHISPER_MODEL_PATH', modelPath)
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    rmSync(modelDir, { recursive: true, force: true })
  })

  function inputDirOfFirstCall(): string {
    return path.dirname(argumentAfter(execFileMock.mock.calls[0][1] as string[], '-i'))
  }

  it('should convert with ffmpeg, transcribe in portuguese with whisper-cli and return the text when both succeed', async () => {
    mockExecFileSteps(ffmpegSucceeds, whisperWrites(' oi James, tudo bem?\n'))
    const whisperCppAudioTranscriberAdapter = new WhisperCppAudioTranscriberAdapter()

    const transcript = await whisperCppAudioTranscriberAdapter.transcribe(Buffer.from('ogg'))

    expect(transcript).toBe('oi James, tudo bem?')
    const [ffmpegCall, whisperCall] = execFileMock.mock.calls
    expect(ffmpegCall[0]).toBe('ffmpeg-test')
    expect(ffmpegCall[1]).toEqual(expect.arrayContaining(['-ar', '16000', '-ac', '1']))
    expect(whisperCall[0]).toBe('whisper-cli-test')
    expect(whisperCall[1]).toEqual(expect.arrayContaining(['-m', modelPath, '-l', 'pt', '-otxt', '-np']))
    expect(ffmpegCall[2]).toEqual(expect.objectContaining({ timeout: 120000 }))
  })

  it('should drop the blank audio marker when whisper finds no speech', async () => {
    mockExecFileSteps(ffmpegSucceeds, whisperWrites('[BLANK_AUDIO]\n'))

    const transcript = await new WhisperCppAudioTranscriberAdapter().transcribe(Buffer.from('ogg'))

    expect(transcript).toBe('')
  })

  it('should remove the temporary directory when the transcription succeeds', async () => {
    mockExecFileSteps(ffmpegSucceeds, whisperWrites('oi'))

    await new WhisperCppAudioTranscriberAdapter().transcribe(Buffer.from('ogg'))

    const inputDir = inputDirOfFirstCall()
    expect(path.basename(inputDir)).toMatch(/^nous-audio-/)
    expect(existsSync(inputDir)).toBe(false)
  })

  it('should fail with INVALID_AUDIO and remove the temporary directory when ffmpeg cannot decode the audio', async () => {
    mockExecFileSteps(() => Object.assign(new Error('Command failed'), { code: 1, stderr: 'Invalid data found when processing input' }))

    const transcription = new WhisperCppAudioTranscriberAdapter().transcribe(Buffer.from('lixo'))

    await expect(transcription).rejects.toMatchObject({ reason: AudioTranscriptionFailureEnum.INVALID_AUDIO })
    expect(existsSync(inputDirOfFirstCall())).toBe(false)
  })

  it('should fail with TIMEOUT and remove the temporary directory when whisper-cli is killed by the timeout', async () => {
    mockExecFileSteps(ffmpegSucceeds, () => Object.assign(new Error('Command failed'), { killed: true, signal: 'SIGTERM' }))

    const transcription = new WhisperCppAudioTranscriberAdapter().transcribe(Buffer.from('ogg'))

    await expect(transcription).rejects.toMatchObject({ reason: AudioTranscriptionFailureEnum.TIMEOUT })
    expect(existsSync(inputDirOfFirstCall())).toBe(false)
  })

  it('should fail with UNAVAILABLE when the ffmpeg binary is missing', async () => {
    mockExecFileSteps(() => Object.assign(new Error('spawn ffmpeg-test ENOENT'), { code: 'ENOENT' }))

    const transcription = new WhisperCppAudioTranscriberAdapter().transcribe(Buffer.from('ogg'))

    await expect(transcription).rejects.toMatchObject({ reason: AudioTranscriptionFailureEnum.UNAVAILABLE })
  })

  it('should fail with UNAVAILABLE when whisper-cli exits with an error', async () => {
    mockExecFileSteps(ffmpegSucceeds, () => Object.assign(new Error('Command failed'), { code: 1 }))

    const transcription = new WhisperCppAudioTranscriberAdapter().transcribe(Buffer.from('ogg'))

    await expect(transcription).rejects.toMatchObject({ reason: AudioTranscriptionFailureEnum.UNAVAILABLE })
  })

  it('should fail with UNAVAILABLE without running any tool when the model file does not exist', async () => {
    vi.stubEnv('WHISPER_MODEL_PATH', path.join(modelDir, 'missing.bin'))

    const transcription = new WhisperCppAudioTranscriberAdapter().transcribe(Buffer.from('ogg'))

    await expect(transcription).rejects.toMatchObject({ reason: AudioTranscriptionFailureEnum.UNAVAILABLE })
    expect(execFileMock).not.toHaveBeenCalled()
  })

  it('should expose the configured size limit when AUDIO_TRANSCRIPTION_MAX_BYTES is set', () => {
    vi.stubEnv('AUDIO_TRANSCRIPTION_MAX_BYTES', '2048')

    expect(new WhisperCppAudioTranscriberAdapter().maxAudioBytes).toBe(2048)
  })
})
