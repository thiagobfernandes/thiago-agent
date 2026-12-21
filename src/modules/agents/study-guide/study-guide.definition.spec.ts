import { AgentMcpServerEnum } from '../../../shared/agent-kit/domain/agent-mcp-server.js'
import { StudyGuideDefinition } from './study-guide.definition.js'

describe('StudyGuideDefinition', () => {
  it('should only read and update progress on the study account when its tools are declared', () => {
    const toolNames = (StudyGuideDefinition.mcpServers ?? [])
      .filter(({ server }) => server === AgentMcpServerEnum.TBFERNANDES)
      .flatMap((mcpServerAccess) => mcpServerAccess.tools ?? ['*'])

    expect(toolNames).toContain('update_study')
    expect(toolNames.every((toolName) => /^(list|update)_/.test(toolName))).toBe(true)
  })
})
