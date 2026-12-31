import { FinalizerEnvironmentSchema } from './finalizer-environment.schema.js'

describe('FinalizerEnvironmentSchema', () => {
  it('should default to sonnet when AGENT_FINALIZER_MODEL is not set', () => {
    const environment = {}

    const { value, error } = FinalizerEnvironmentSchema.validate(environment)

    expect(error).toBeUndefined()
    expect(value.AGENT_FINALIZER_MODEL).toBe('sonnet')
  })

  it('should default to sonnet when AGENT_FINALIZER_MODEL is blank', () => {
    const environment = { AGENT_FINALIZER_MODEL: '  ' }

    const { value, error } = FinalizerEnvironmentSchema.validate(environment)

    expect(error).toBeUndefined()
    expect(value.AGENT_FINALIZER_MODEL).toBe('sonnet')
  })

  it('should keep the configured model when AGENT_FINALIZER_MODEL is set', () => {
    const environment = { AGENT_FINALIZER_MODEL: 'haiku' }

    const { value, error } = FinalizerEnvironmentSchema.validate(environment)

    expect(error).toBeUndefined()
    expect(value.AGENT_FINALIZER_MODEL).toBe('haiku')
  })
})

describe('FinalizerDefinition', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  // O valor vem do ambiente do processo, que tem precedência sobre o .env carregado pelo dotenv.
  it('should use the configured model when AGENT_FINALIZER_MODEL is set', async () => {
    vi.stubEnv('AGENT_FINALIZER_MODEL', 'haiku')
    vi.resetModules()

    const { FinalizerDefinition } = await import('./finalizer.definition.js')

    expect(FinalizerDefinition.model).toBe('haiku')
  })

  it('should have turns left for the final message when it asks Hermes for something first', async () => {
    const { FinalizerDefinition } = await import('./finalizer.definition.js')

    expect(FinalizerDefinition.maxTurns).toBeGreaterThan(2)
  })
})
