import { END } from '@langchain/langgraph'
import { ExecutionTrackEnum } from '../../../agents/index.js'
import { HandoffAgentEnum } from './technical-handoff.js'
import { HandoffStatusEnum } from '../../domain/enums/handoff-status.enum.js'
import { TaskExecutionNodeEnum } from '../../domain/enums/task-execution-node.enum.js'
import { MAX_REVIEW_ROUNDS, UNTRACKED_DEVELOPMENT, routeAfterDevelopment, routeAfterPlanning, routeAfterReview } from '../routing/track-routing.js'
import type { TaskExecutionStateType } from './task-execution.state.js'

// Fixa como cada trilha anda pelo grafo. A troca das rotas por declarações (docs/proposta-rotas-por-trilha.md) não pode mudar
// nenhuma linha desta tabela.

const ALL_TRACKS = Object.values(ExecutionTrackEnum)
const CARD_TRACKS = [ExecutionTrackEnum.DEVELOPMENT, ExecutionTrackEnum.VALIDATION]
const DEVELOPER_TRACKS = ALL_TRACKS.filter((track) => track !== ExecutionTrackEnum.LEARNING_ROADMAP)
const REVIEW_WHEN_CHANGED_TRACKS = [ExecutionTrackEnum.RESEARCH, ExecutionTrackEnum.TEXT_DELIVERY, ExecutionTrackEnum.VISUAL_ASSET]

type StateOptionsType = {
  track?: ExecutionTrackEnum
  card?: boolean
  blocked?: boolean
  changedFiles?: string[]
  approved?: boolean
  reviewRounds?: number
  reviewRoundLimit?: number
  handoffToSupervisor?: boolean
}

function buildState(options: StateOptionsType): TaskExecutionStateType {
  const handoffs = options.handoffToSupervisor
    ? [{ id: 'handoff-1', to: HandoffAgentEnum.SUPERVISOR, status: HandoffStatusEnum.PENDING }]
    : []
  return {
    trelloCardId: options.card === false ? undefined : 'card-1',
    executionPlan: {
      track: options.track,
      summary: 'plano',
      steps: [],
      affectedPaths: [],
      acceptanceCriteria: [],
      blockingQuestions: options.blocked ? ['dúvida'] : [],
    },
    developerReport: { summary: 'feito', changedFiles: options.changedFiles ?? [] },
    reviewVerdict: { approved: options.approved ?? false, issues: [] },
    reviewRounds: options.reviewRounds ?? 1,
    reviewRoundLimit: options.reviewRoundLimit,
    pendingHandoffId: options.handoffToSupervisor ? 'handoff-1' : undefined,
    technicalHandoffs: handoffs,
  } as unknown as TaskExecutionStateType
}

describe('track routing characterization: after planning', () => {
  it.each(ALL_TRACKS)('should stop when the plan of %s has blocking questions', (track) => {
    expect(routeAfterPlanning(buildState({ track, blocked: true }))).toBe(END)
  })

  it.each(CARD_TRACKS)('should stop when %s has no Trello card', (track) => {
    expect(routeAfterPlanning(buildState({ track, card: false }))).toBe(END)
  })

  it.each(DEVELOPER_TRACKS)('should send %s to the Developer', (track) => {
    expect(routeAfterPlanning(buildState({ track }))).toBe(TaskExecutionNodeEnum.DEVELOPER)
  })

  it.each(REVIEW_WHEN_CHANGED_TRACKS)('should send %s to the Developer even without a card', (track) => {
    expect(routeAfterPlanning(buildState({ track, card: false }))).toBe(TaskExecutionNodeEnum.DEVELOPER)
  })

  it('should send the learning roadmap to its architect, with or without a card', () => {
    expect(routeAfterPlanning(buildState({ track: ExecutionTrackEnum.LEARNING_ROADMAP }))).toBe(TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT)
    expect(routeAfterPlanning(buildState({ track: ExecutionTrackEnum.LEARNING_ROADMAP, card: false }))).toBe(
      TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT,
    )
  })

  it('should send a plan without track to the Developer, even without a card', () => {
    expect(routeAfterPlanning(buildState({}))).toBe(TaskExecutionNodeEnum.DEVELOPER)
    expect(routeAfterPlanning(buildState({ card: false }))).toBe(TaskExecutionNodeEnum.DEVELOPER)
  })
})

describe('track routing characterization: after development', () => {
  it.each(DEVELOPER_TRACKS)('should stop when %s has blocking questions', (track) => {
    expect(routeAfterDevelopment(buildState({ track, blocked: true, changedFiles: ['src/a.ts'] }))).toBe(END)
  })

  it.each(DEVELOPER_TRACKS)('should go back to the Supervisor when %s has a pending handoff to it', (track) => {
    expect(routeAfterDevelopment(buildState({ track, handoffToSupervisor: true, changedFiles: ['src/a.ts'] }))).toBe(TaskExecutionNodeEnum.SUPERVISOR)
  })

  it.each(DEVELOPER_TRACKS)('should refuse files changed by %s without a Trello card', (track) => {
    expect(() => routeAfterDevelopment(buildState({ track, card: false, changedFiles: ['src/a.ts'] }))).toThrow(UNTRACKED_DEVELOPMENT)
  })

  it('should finalize validation with or without changed files', () => {
    expect(routeAfterDevelopment(buildState({ track: ExecutionTrackEnum.VALIDATION }))).toBe(TaskExecutionNodeEnum.FINALIZER)
    expect(routeAfterDevelopment(buildState({ track: ExecutionTrackEnum.VALIDATION, changedFiles: ['docs/validacao/r.md'] }))).toBe(
      TaskExecutionNodeEnum.FINALIZER,
    )
  })

  it.each(REVIEW_WHEN_CHANGED_TRACKS)('should finalize %s without changed files, even without a card', (track) => {
    expect(routeAfterDevelopment(buildState({ track }))).toBe(TaskExecutionNodeEnum.FINALIZER)
    expect(routeAfterDevelopment(buildState({ track, card: false }))).toBe(TaskExecutionNodeEnum.FINALIZER)
  })

  it.each(REVIEW_WHEN_CHANGED_TRACKS)('should review %s with changed files', (track) => {
    expect(routeAfterDevelopment(buildState({ track, changedFiles: ['src/a.ts'] }))).toBe(TaskExecutionNodeEnum.REVIEWER)
  })

  it('should always review development, even without changed files', () => {
    expect(routeAfterDevelopment(buildState({ track: ExecutionTrackEnum.DEVELOPMENT }))).toBe(TaskExecutionNodeEnum.REVIEWER)
    expect(routeAfterDevelopment(buildState({ track: ExecutionTrackEnum.DEVELOPMENT, changedFiles: ['src/a.ts'] }))).toBe(TaskExecutionNodeEnum.REVIEWER)
  })

  it('should review a plan without track', () => {
    expect(routeAfterDevelopment(buildState({}))).toBe(TaskExecutionNodeEnum.REVIEWER)
  })
})

describe('track routing characterization: after review', () => {
  const REVIEWED_TRACKS = [ExecutionTrackEnum.DEVELOPMENT, ...REVIEW_WHEN_CHANGED_TRACKS]

  it.each(REVIEWED_TRACKS)('should stop when the review of %s asks a question', (track) => {
    expect(routeAfterReview(buildState({ track, blocked: true, approved: true }))).toBe(END)
  })

  it.each(REVIEWED_TRACKS)('should document %s after approval', (track) => {
    expect(routeAfterReview(buildState({ track, approved: true }))).toBe(TaskExecutionNodeEnum.DOCUMENTATION)
  })

  it.each(REVIEWED_TRACKS)('should send %s back to the Developer while there are rounds left', (track) => {
    expect(routeAfterReview(buildState({ track, reviewRounds: MAX_REVIEW_ROUNDS - 1 }))).toBe(TaskExecutionNodeEnum.DEVELOPER)
  })

  it.each(REVIEWED_TRACKS)('should finalize %s when the review rounds run out', (track) => {
    expect(routeAfterReview(buildState({ track, reviewRounds: MAX_REVIEW_ROUNDS }))).toBe(TaskExecutionNodeEnum.FINALIZER)
  })

  it('should respect a resumed review with a higher round limit', () => {
    expect(routeAfterReview(buildState({ reviewRounds: MAX_REVIEW_ROUNDS, reviewRoundLimit: MAX_REVIEW_ROUNDS + 2 }))).toBe(
      TaskExecutionNodeEnum.DEVELOPER,
    )
    expect(routeAfterReview(buildState({ reviewRounds: MAX_REVIEW_ROUNDS + 2, reviewRoundLimit: MAX_REVIEW_ROUNDS + 2 }))).toBe(
      TaskExecutionNodeEnum.FINALIZER,
    )
  })
})
