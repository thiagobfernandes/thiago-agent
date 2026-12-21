import { AgentOutputType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { SupervisorDefinition } from './supervisor.definition.js'

export type SupervisorInputType = { request: string }
export type ExecutionPlanType = AgentOutputType<typeof SupervisorDefinition>
