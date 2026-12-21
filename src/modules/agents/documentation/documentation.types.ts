import { AgentOutputType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { DocumentationDefinition } from './documentation.definition.js'

export type DocumentationInputType = {
  request: string
  developerSummary: string
  changedFiles: string[]
}
export type DocumentationReportType = AgentOutputType<typeof DocumentationDefinition>
