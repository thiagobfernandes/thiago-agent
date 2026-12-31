import { ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common'
import type { ExecutionContext } from '@nestjs/common'
import { STUDIO_TOKEN_HEADER, StudioAccessGuard } from './studio-access.guard.js'

const STUDIO_TOKEN = 'studio-token-with-at-least-32-characters'

function buildContext(remoteAddress: string, token?: string): ExecutionContext {
  const fastifyRequest = { raw: { socket: { remoteAddress } }, headers: token ? { [STUDIO_TOKEN_HEADER]: token } : {} }
  return { switchToHttp: () => ({ getRequest: () => fastifyRequest }) } as unknown as ExecutionContext
}

describe('StudioAccessGuard', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('should let the request through when it comes from this machine with the token', () => {
    vi.stubEnv('STUDIO_API_TOKEN', STUDIO_TOKEN)

    const allowed = new StudioAccessGuard().canActivate(buildContext('::ffff:127.0.0.1', STUDIO_TOKEN))

    expect(allowed).toBe(true)
  })

  it('should refuse the request when it comes from the network even with the token', () => {
    vi.stubEnv('STUDIO_API_TOKEN', STUDIO_TOKEN)

    expect(() => new StudioAccessGuard().canActivate(buildContext('192.168.0.20', STUDIO_TOKEN))).toThrow(ForbiddenException)
  })

  it('should refuse the request when the token is wrong or missing', () => {
    vi.stubEnv('STUDIO_API_TOKEN', STUDIO_TOKEN)
    const studioAccessGuard = new StudioAccessGuard()

    expect(() => studioAccessGuard.canActivate(buildContext('127.0.0.1', STUDIO_TOKEN.replace('a', 'b')))).toThrow(UnauthorizedException)
    expect(() => studioAccessGuard.canActivate(buildContext('127.0.0.1'))).toThrow(UnauthorizedException)
  })

  it('should hide the API when no token is configured', () => {
    vi.stubEnv('STUDIO_API_TOKEN', '')

    expect(() => new StudioAccessGuard().canActivate(buildContext('127.0.0.1', STUDIO_TOKEN))).toThrow(NotFoundException)
  })
})
