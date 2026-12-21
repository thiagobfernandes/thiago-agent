import { Controller, Get, Logger } from '@nestjs/common'
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify'
import { Test } from '@nestjs/testing'
import { CorrelationContext } from '../context/correlation-context.js'
import { StructuredLoggerService } from '../logger/structured-logger.service.js'
import { ObservabilityModule } from '../observability.module.js'

@Controller('probe')
class ProbeController {
  private readonly logger = new Logger(ProbeController.name)

  @Get()
  probe(): { requestId?: string } {
    this.logger.log('inside handler')
    return { requestId: CorrelationContext.get().requestId }
  }
}

describe('RequestContextMiddleware', () => {
  let app: NestFastifyApplication
  const lines: string[] = []

  beforeAll(async () => {
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
      lines.push(String(chunk))
      return true
    })
    const testingModule = await Test.createTestingModule({ imports: [ObservabilityModule], controllers: [ProbeController] }).compile()
    app = testingModule.createNestApplication<NestFastifyApplication>(new FastifyAdapter(), { bufferLogs: true })
    app.useLogger(app.get(StructuredLoggerService))
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
  })

  afterAll(async () => {
    await app.close()
    vi.restoreAllMocks()
  })

  it('should propagate the request id to handler logs and log start and finish without the query string', async () => {
    const response = await app.inject({ method: 'GET', url: '/probe?hub.verify_token=secret', headers: { 'x-request-id': 'req-12345678' } })

    expect(response.headers['x-request-id']).toBe('req-12345678')
    expect(response.json()).toEqual({ requestId: 'req-12345678' })
    const requestLines = lines.filter((line) => line.includes('[requestId=req-12345678]'))
    expect(requestLines).toHaveLength(3)
    expect(requestLines[0]).toContain('--> GET /probe')
    expect(requestLines[1]).toContain('[ProbeController] [requestId=req-12345678] inside handler')
    expect(requestLines[2]).toMatch(/<-- GET \/probe 200 \d+ms/)
    expect(requestLines.join('')).not.toContain('secret')
  })
})
