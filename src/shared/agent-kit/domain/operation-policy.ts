import { AgentRoleEnum as Role } from './agent-role.enum.js'

export enum Operation {
  Conversation = 'conversation',
  Query = 'query',
  Research = 'research',
  Management = 'project_management',
  Audit = 'repository_audit',
  Development = 'development',
  Review = 'technical_review',
  Documentation = 'documentation',
  Infrastructure = 'infrastructure',
  Prospecting = 'prospecting',
  Validation = 'validation',
  VisualAsset = 'visual_asset',
}

type Rules = { card: boolean; technical: boolean; access: 'none' | 'public' | 'read' | 'write' | 'docs' | 'test'; complexity: 'low' | 'medium' | 'high' }
export const policies: Record<Operation, Rules> = {
  [Operation.Conversation]: { card: false, technical: false, access: 'none', complexity: 'low' },
  [Operation.Query]: { card: false, technical: false, access: 'read', complexity: 'low' },
  [Operation.Research]: { card: false, technical: false, access: 'public', complexity: 'low' },
  [Operation.Management]: { card: true, technical: false, access: 'none', complexity: 'medium' },
  [Operation.Audit]: { card: true, technical: true, access: 'read', complexity: 'medium' },
  [Operation.Development]: { card: true, technical: true, access: 'write', complexity: 'high' },
  [Operation.Review]: { card: true, technical: true, access: 'read', complexity: 'high' },
  [Operation.Documentation]: { card: true, technical: true, access: 'docs', complexity: 'medium' },
  [Operation.Infrastructure]: { card: true, technical: true, access: 'write', complexity: 'high' },
  [Operation.Prospecting]: { card: true, technical: false, access: 'public', complexity: 'medium' },
  [Operation.Validation]: { card: true, technical: true, access: 'test', complexity: 'medium' },
  // Peça visual: lê o projeto (marca, guia) e gera imagem no Codex; não grava no repositório.
  [Operation.VisualAsset]: { card: true, technical: true, access: 'read', complexity: 'medium' },
}

// Validação (QA) roda comandos à vontade, mas só grava o relatório e os arquivos de teste nestas pastas, nunca o código.
export const VALIDATION_WRITE_DIRS = ['docs/validacao', 'storage/validation'] as const

export function isValidationPath(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, '/')
  if (normalized.split('/').includes('..')) return false
  return VALIDATION_WRITE_DIRS.some(
    (dir) => normalized.startsWith(dir + '/') || normalized.startsWith('./' + dir + '/') || normalized.includes('/' + dir + '/'),
  )
}

// Pedido que começa mandando testar ou validar o que já existe. Só no início: a mesma palavra no meio de um plano descrito
// (critério "testar o login") não muda a operação. Escrever teste automatizado no código é desenvolvimento, reconhecido antes.
const VALIDATION_REQUEST =
  /^(?:atlas[, ]+)?(?:por favor[, ]+)?(?:(?:quero|preciso) que (?:voce )?)?(?:valide|validar|valida|teste|testar|testa|homologue|homologar|reproduza|reproduzir|rode os testes|rodar os testes|faca (?:o |um )?qa)\b/

// Pedido de peça visual (imagem, arte, banner...). Vem depois do desenvolvimento: "upload de imagem no endpoint" continua código.
const VISUAL_ASSET_VERB = /\b(?:crie|cria|criar|gere|gera|gerar|faca|faz|fazer|quero|preciso|monte|montar|produza|produzir|desenhe)\b/
const VISUAL_ASSET_PIECE =
  /\b(?:imagem|imagens|arte|artes|banners?|criativos?|flyers?|thumbnails?|ilustracao|ilustracoes|peca visual|pecas visuais|post (?:de|para|pro|no) (?:instagram|linkedin|marketing|divulgacao))\b/

export function normalizeRequest(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

export function classifyRequest(text: string): Operation {
  const t = normalizeRequest(text)
  if (/^(?:oi|ola|opa|bom dia|boa tarde|boa noite|obrigado|valeu)[!., ]*$/.test(t)) return Operation.Conversation
  if (
    /^(?:atlas[, ]+)?(?:qual|quais|onde|quando|como (?:esta|funciona|faco)|o que (?:e|significa)|status|historico|mostre o status|resumo semanal|daily)\b/.test(
      t,
    )
  )
    return Operation.Query
  if (/^(?:me explique|explique|o que voce acha|duvida sobre)\b/.test(t)) return Operation.Query
  if (/^\b(?:pesquise|pesquisar|investigue|busque)\b/.test(t) && !requiresSpecificApproval(t)) return Operation.Research
  if (/\b(?:prospect\w*|leads?|prospeccao)\b/.test(t)) return Operation.Prospecting
  if (
    /\b(?:deploy|infraestrutura|infra|kubernetes|terraform|dockerfile|pipeline ci|producao)\b/.test(
      t.replace(/\b(?:sem|nao) (?:fazer |rodar )?(?:deploy|push|publicar|commit)\b/g, ''),
    )
  )
    return Operation.Infrastructure
  if (/\b(?:git (?:fetch|log|branch|diff|show)|origin\/main|auditori[ae]|audite|auditar|compare os commits|reconte a efd|conferir as branches)\b/.test(t))
    return Operation.Audit
  if (/\b(?:code review|revisao tecnica|revise|revisar|revise o codigo|review do pr)\b/.test(t)) return Operation.Review
  if (/\b(?:documente|documentar|atualize a documentacao|escreva o readme|atualizar o readme)\b/.test(t)) return Operation.Documentation
  if (
    /\b(?:implemente|implementar|implementa|corrija|corrige|corrigir|refatore|refatorar|desenvolva|desenvolver|conserte)\b/.test(t) ||
    (/\b(?:crie|cria|criar|adicionar|adicione|ajuste|mude|faca|quero|preciso)\b/.test(t) &&
      /\b(?:scripts?|skills?|rules?|codigo|endpoints?|migrations?|backend|frontend|bug|api|testes? automatizados)\b/.test(t))
  )
    return Operation.Development
  if (VISUAL_ASSET_VERB.test(t) && VISUAL_ASSET_PIECE.test(t) && !requiresSpecificApproval(t)) return Operation.VisualAsset
  if (VALIDATION_REQUEST.test(t) && !requiresSpecificApproval(t)) return Operation.Validation
  if (
    /\b(?:planeje|planejar|organize|organizar|crie|criar|abra|registre|atualize|mova)\b.*\b(?:projeto|sprint|tarefas?|cards?|cartao|milestone|backlog|trello|quadro)\b/.test(
      t,
    )
  )
    return Operation.Management
  if (requiresSpecificApproval(t)) return Operation.Management
  if (/\b(?:pesquise|pesquisa|pesquisar|investigue|busque)\b/.test(t)) return Operation.Research
  if (/\b(?:status|progresso|relatorio|andamento|resumo|backlog|consulta|liste|listar|consultar)\b/.test(t) || t.endsWith('?')) return Operation.Query
  return Operation.Conversation
}

export type ExecutionPolicy = {
  slug: string
  professional: boolean
  confidential: boolean
  operation: Operation
  complexity: Rules['complexity']
  // plan: estimativa do Atlas no plano aprovado; operation: padrão conservador da operação (tarefa sem estimativa).
  complexitySource?: 'plan' | 'operation'
  // Pedido com efeito externo que exige aprovação específica (deploy, publicar, excluir, enviar a terceiros).
  externalEffect?: boolean
  approved: boolean
  cardOnly?: boolean
  fetch?: boolean
  auditRepositories?: string[]
  repositories: string[]
  withdrawnRepositories?: string[]
}
export const technicalRoles = new Set([Role.SUPERVISOR, Role.DEVELOPER, Role.REVIEWER, Role.DOCUMENTATION, Role.ARGOS, Role.MACHINE_OPERATOR, Role.BULK_READER])

export function requiresSpecificApproval(text: string) {
  const request = normalizeRequest(text).replace(/\b(?:sem|nao) (?:fazer |rodar )?(?:deploy|push|publicar|commit)\b/g, '')
  return /\b(?:deploy|producao|push|publique|publicar|exclua|excluir|apague|apagar|delete|destruir|comprar|pagar|cobrar|enviar para terceiros|dados sensiveis|drop table)\b/.test(
    request,
  )
}
