import type { AgentOutputType } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import type { BulkReaderDefinition } from './bulk-reader.definition.js'

export type BulkReaderInputType = { requestedBy: string; question: string; paths: string[] }

export type BulkReaderOutputType = AgentOutputType<typeof BulkReaderDefinition>
