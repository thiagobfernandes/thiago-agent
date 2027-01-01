import path from 'node:path'
import type { AgentExecutionResultType } from '../../../../shared/agent-kit/domain/agent-execution.type.js'
import { ExecutionTrackEnum } from '../../../agents/index.js'
import type { DeveloperReportType } from '../../../agents/index.js'
import type { TaskExecutionStateType } from './task-execution.state.js'

export function extractFinalArt(developerReport: DeveloperReportType | undefined): string[] {
  const finalArt = developerReport && 'finalArt' in developerReport ? developerReport.finalArt : undefined
  return Array.isArray(finalArt) ? finalArt.filter((item): item is string => typeof item === 'string') : []
}

export function buildFinalArtAttachments(exported: string[], developerReport: DeveloperReportType): DeveloperReportType['attachments'] {
  const caption = 'caption' in developerReport && typeof developerReport.caption === 'string' ? developerReport.caption : undefined
  return exported.map((filePath, index) => ({ path: filePath, fileName: path.basename(filePath), ...(index === 0 && caption ? { caption } : {}) }))
}

// O plano pode pedir arquivos que a peça visual não grava: o Finalizer recebe o que o sistema vai enviar de fato e não cobra o resto.
export function buildVisualDeliveryNote({ executionPlan, developerReport }: Pick<TaskExecutionStateType, 'executionPlan' | 'developerReport'>): string | undefined {
  if (executionPlan?.track !== ExecutionTrackEnum.VISUAL_ASSET) return undefined
  const fileNames = developerReport?.attachments?.map((attachment) => attachment.fileName ?? path.basename(attachment.path)) ?? []
  if (!fileNames.length) return 'Nenhuma imagem será enviada: a arte não foi encontrada. Diga isso em "Falta" e não afirme que a arte foi entregue.'
  const caption = developerReport && 'caption' in developerReport && typeof developerReport.caption === 'string' ? developerReport.caption : undefined
  return [
    `O sistema envia junto com a sua mensagem: ${fileNames.join(', ')}.`,
    ...(caption ? [`Legenda que acompanha a imagem: ${caption}`] : []),
    'Pasta de entrega, publicacao.md e commit não fazem parte da peça visual, mesmo que o plano cite: não são pendência.',
    'A arte não leva nome de outras marcas: "chat", "mensagens" ou "conversa" no lugar de WhatsApp é o esperado, não erro.',
  ].join('\n')
}

// Imagem gerada pelo runtime (peça visual) vira anexo do relatório: o envio pelo WhatsApp já trata foto e legenda.
export function withGeneratedAttachments({ output, generatedFiles }: AgentExecutionResultType<DeveloperReportType>): DeveloperReportType {
  if (!generatedFiles?.length) return output
  const caption = 'caption' in output && typeof output.caption === 'string' ? output.caption : undefined
  const generated = generatedFiles.map((filePath, index) => ({
    path: filePath,
    fileName: path.basename(filePath),
    ...(index === 0 && caption ? { caption } : {}),
  }))
  return { ...output, attachments: [...(output.attachments ?? []), ...generated] }
}
