import { DebatePerspectiveEnum } from '../../../agents/index.js'
import { buildDebateReply, isExplicitDebateRequest } from './technical-debate-reply.builder.js'

describe('technical debate reply', () => {
  it.each([
    'Reúna a equipe para discutir Kafka e RabbitMQ',
    'reúna Supervisor e Developer para discutir Kafka',
    'quero uma segunda opinião sobre a migração',
    'Debatam Postgres x Mongo',
  ])('should accept the explicit request %s', (text) => expect(isExplicitDebateRequest(text)).toBe(true))

  it.each(['O que é Kafka?', 'Kafka é melhor que RabbitMQ?', 'Implemente a fila com RabbitMQ'])('should not open a debate for %s', (text) =>
    expect(isExplicitDebateRequest(text)).toBe(false),
  )

  it('should show disagreement, alternatives, the partial analysis and that nothing ran', () => {
    const reply = buildDebateReply(
      {
        recommendation: 'RabbitMQ por enquanto.',
        consensus: false,
        assumptions: ['volume baixo'],
        divergences: ['Developer prefere Kafka pelo reprocessamento'],
        alternatives: [{ option: 'Kafka', when: 'se precisar reprocessar eventos' }],
        nextStep: 'medir o pico de mensagens',
      },
      [DebatePerspectiveEnum.RISK],
    )

    expect(reply).toContain('Recomendação da equipe técnica (sem consenso): RabbitMQ por enquanto.')
    expect(reply).toContain('• Developer prefere Kafka pelo reprocessamento')
    expect(reply).toContain('• Kafka: se precisar reprocessar eventos')
    expect(reply).toContain('Análise parcial: faltou a visão de riscos (Reviewer).')
    expect(reply).toContain('nada foi alterado nem publicado')
  })
})
