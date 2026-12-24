import { Module } from '@nestjs/common'
import { TranscribeAudioUseCase } from './application/use-cases/transcribe-audio.use-case.js'
import { AudioTranscriberPort } from './domain/ports/audio-transcriber.port.js'
import { WhisperCppAudioTranscriberAdapter } from './infrastructure/whisper-cpp.audio-transcriber.adapter.js'

@Module({
  providers: [TranscribeAudioUseCase, { provide: AudioTranscriberPort, useClass: WhisperCppAudioTranscriberAdapter }],
  exports: [TranscribeAudioUseCase],
})
export class TranscriptionModule {}
