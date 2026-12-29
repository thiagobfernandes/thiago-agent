// Pedido com o que viaja junto dele: o destino já decidido e o documento que o solicitante mandou. É texto puro para seguir pelos
// mesmos campos (plano em discussão, pedido da tarefa, histórico) sem mudar o banco. Quem classifica o pedido olha só `instruction`:
// o conteúdo de um documento é dado e não pode escolher rota nem permissão.
export type ReceivedDocumentType = { fileName: string; text: string }
export type RequestEnvelopeType = { instruction: string; studyPlan?: boolean; document?: ReceivedDocumentType }

const STUDY_PLAN_MARKER = '[NOUS: plano de estudos, executa o Learning Path Architect]\n'
const DOCUMENT_TAG = /<(\/?)documento-recebido/gi
const DOCUMENT_BLOCK = /\n\n<documento-recebido nome="([^"\n]*)">\n([\s\S]*)\n<\/documento-recebido>$/

export function buildRequestEnvelope({ instruction, studyPlan, document }: RequestEnvelopeType): string {
  const marker = studyPlan ? STUDY_PLAN_MARKER : ''
  if (!document) return marker + instruction
  const fileName = document.fileName.replace(/["\r\n]/g, ' ').trim()
  return `${marker}${escapeDocumentTag(instruction)}\n\n<documento-recebido nome="${fileName}">\n${escapeDocumentTag(document.text)}\n</documento-recebido>`
}

export function parseRequestEnvelope(request: string): RequestEnvelopeType {
  const studyPlan = request.startsWith(STUDY_PLAN_MARKER)
  const body = studyPlan ? request.slice(STUDY_PLAN_MARKER.length) : request
  const documentMatch = DOCUMENT_BLOCK.exec(body)
  if (!documentMatch) return { instruction: body, studyPlan }
  return { instruction: body.slice(0, documentMatch.index), studyPlan, document: { fileName: documentMatch[1], text: documentMatch[2] } }
}

// O documento não consegue fechar o próprio bloco e se passar por instrução.
function escapeDocumentTag(text: string): string {
  return text.replace(DOCUMENT_TAG, '&lt;$1documento-recebido')
}
