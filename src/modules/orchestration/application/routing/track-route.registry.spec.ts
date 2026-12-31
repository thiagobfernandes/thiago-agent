import { ExecutionTrackEnum } from '../../../agents/index.js'
import { TaskExecutionNodeEnum } from '../../domain/enums/task-execution-node.enum.js'
import { findTrackRoute, listExecutorNodes, requiresProjectCard, TRACK_ROUTES, UNTRACKED_ROUTE } from './track-route.registry.js'

describe('track route registry', () => {
  it('should declare every execution track exactly once', () => {
    const declared = TRACK_ROUTES.map((route) => route.track)

    expect([...declared].sort()).toEqual(Object.values(ExecutionTrackEnum).sort())
  })

  it('should fall back to the untracked route when the plan has no track', () => {
    expect(findTrackRoute(undefined)).toBe(UNTRACKED_ROUTE)
  })

  it('should require a Trello card only for tracks that write to the workspace', () => {
    const withCard = Object.values(ExecutionTrackEnum).filter((track) => requiresProjectCard(track))

    expect(withCard.sort()).toEqual([ExecutionTrackEnum.DEVELOPMENT, ExecutionTrackEnum.VALIDATION].sort())
    expect(requiresProjectCard(undefined)).toBe(false)
  })

  it('should list each executor node once for the graph edges', () => {
    expect(listExecutorNodes()).toEqual([TaskExecutionNodeEnum.DEVELOPER, TaskExecutionNodeEnum.LEARNING_PATH_ARCHITECT])
  })
})
