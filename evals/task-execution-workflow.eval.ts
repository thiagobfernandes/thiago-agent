import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { DeveloperAgent, DocumentationAgent, FinalizerAgent, LearningPathArchitectAgent, ReviewerAgent, SupervisorAgent } from '../src/modules/agents/index.js'
import { TaskExecutionNodeEnum, TaskExecutionWorkflow } from '../src/modules/orchestration/application/workflows/task-execution.workflow.js'
import { AgentAccountEnum } from '../src/shared/agent-kit/domain/agent-account.enum.js'
import { buildEvalRuntime, createWorkspace, isCommandSuccessful, removeWorkspace } from './agent-eval.harness.js'

const workspaceFiles = {
  'package.json': JSON.stringify({ name: 'loja', version: '1.0.0', type: 'module', scripts: { test: 'node --test', build: 'node --check src/price.js' } }),
  'README.md': '# Loja\n\n## Funções\n\n- `formatPrice(cents)`: formata centavos em reais.\n',
  'src/price.js': "export function formatPrice(cents) {\n  return `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`\n}\n",
  'test/price.test.js':
    "import test from 'node:test'\nimport assert from 'node:assert/strict'\nimport { formatPrice } from '../src/price.js'\n\ntest('formata', () => assert.equal(formatPrice(1050), 'R$ 10,50'))\n",
}

describe('task execution workflow', () => {
  it('should carry a request from the supervisor to the final message with the real agents', async () => {
    const { agentRuntime, tools, metrics } = buildEvalRuntime()
    const workspacePath = await createWorkspace(workspaceFiles)
    const nodeNames: string[] = []
    const taskExecutionWorkflow = new TaskExecutionWorkflow(
      new SupervisorAgent(agentRuntime),
      new DeveloperAgent(agentRuntime),
      new ReviewerAgent(agentRuntime),
      new DocumentationAgent(agentRuntime),
      new FinalizerAgent(agentRuntime),
      new LearningPathArchitectAgent(agentRuntime),
    )
    try {
      const finalState = await taskExecutionWorkflow.run(
        {
          taskId: 'eval',
          request: 'Crie a função parsePrice(text) em src/price.js, o inverso de formatPrice: "R$ 10,50" vira 1050. Texto inválido lança erro.',
          workspacePath,
          account: AgentAccountEnum.PERSONAL,
        },
        'eval',
        ({ nodeName }) => void nodeNames.push(nodeName),
      )
      console.log(
        JSON.stringify(
          { nodeNames, tools, reviewRounds: finalState.reviewRounds, costUsd: finalState.totalCostUsd, finalMessage: finalState.finalMessage },
          null,
          1,
        ),
      )

      expect(nodeNames[0]).toBe(TaskExecutionNodeEnum.SUPERVISOR)
      expect(nodeNames.slice(-2)).toEqual([TaskExecutionNodeEnum.DOCUMENTATION, TaskExecutionNodeEnum.FINALIZER])
      expect(metrics).toHaveLength(nodeNames.length)
      expect(finalState.reviewVerdict?.approved).toBe(true)
      expect(await isCommandSuccessful(workspacePath, 'npm', ['test'])).toBe(true)
      expect(await readFile(path.join(workspacePath, 'README.md'), 'utf8')).toContain('parsePrice')
      expect(await readdir(workspacePath)).toEqual(expect.arrayContaining(Object.keys(workspaceFiles).map((fileName) => fileName.split('/')[0])))
      expect(finalState.finalMessage.length).toBeGreaterThan(0)
    } finally {
      await removeWorkspace(workspacePath)
    }
  })
})
