import { z } from 'zod'
import { defineAgent } from '../../../shared/agent-kit/domain/agent-definition.type.js'
import { AgentMcpServerEnum, CONTEXT7_DOCS_TOOLS, FORGEJO_READ_TOOLS, POSTGRES_READ_TOOLS } from '../../../shared/agent-kit/domain/agent-mcp-server.js'
import { AgentPermissionModeEnum } from '../../../shared/agent-kit/domain/agent-permission-mode.enum.js'
import { AgentRoleEnum } from '../../../shared/agent-kit/domain/agent-role.enum.js'
import { AgentToolNameEnum, AgentToolPresets, allowCommand } from '../../../shared/agent-kit/domain/agent-tool.js'
import { HandoffAnswerSchema, HandoffRequestSchema } from '../technical-handoff.schema.js'

const DeveloperAttachmentSchema = z.object({
  path: z.string(),
  fileName: z.string(),
  caption: z.string().optional(),
  recipientPhone: z.string().regex(/^\d+$/).optional(),
})

const DeveloperMessageSchema = z.object({
  recipientPhone: z.string().regex(/^\d+$/),
  text: z.string().min(1),
})

// O backend decide se a entrega foi validada a partir destes campos, não do texto do resumo.
const VerificationSchema = z.object({
  criteria: z.array(z.object({ criterion: z.string(), status: z.enum(['met', 'not_met', 'not_verified']), evidence: z.string().optional() })),
  commands: z.array(
    z.object({
      command: z.string(),
      result: z.enum(['passed', 'failed', 'not_run']),
      exitCode: z.number().int().optional(),
      detail: z.string().optional(),
    }),
  ),
  gaps: z.array(z.string()),
})

const ReviewResponseSchema = z.object({
  file: z.string(),
  issue: z.string(),
  decision: z.enum(['fixed', 'disputed']),
  evidence: z.string(),
  alternative: z.string().optional(),
})

// Falta de acesso não é decisão do dono: o sistema copia os arquivos para a pasta da tarefa ou pede ao Hermes e roda a etapa de novo.
const AccessRequestSchema = z.object({
  reason: z.string().trim().min(3).max(400),
  paths: z.array(z.string().trim().min(1)).max(20),
  commands: z.array(z.string().trim().min(1).max(500)).max(10),
})

// Mesmas regras de parada em todos os perfis do Developer: pergunta ao dono só no que é dele (os três casos da regra do projeto).
export const OWNER_DECISION_RULE =
  'Pergunte ao dono (ownerDecision) só o que é dele: efeito externo ou irreversível fora do plano, escolha de produto que plano, código e regras do projeto não respondem, ou credencial. Pergunta objetiva, com o que falta. Não pergunte "quer que eu siga?".'
export const ACCESS_REQUEST_RULE =
  "Falta de acesso não é pergunta ao dono: para ler algo fora da sua pasta ou rodar um comando que você não pode, preencha accessRequest (motivo, caminhos absolutos, comandos exatos sem && nem pipe). O sistema copia ou pede ao Hermes e você roda de novo com 'Acesso resolvido pelo sistema'. Arquivo que não existe não bloqueia: siga o plano e registre a lacuna."

const DeveloperReportSchema = z.object({
  // Campo legado (RM-024): o grafo o converte em transferência ao Supervisor. Com handoff junto, vale só o handoff.
  technicalQuestion: z.string().trim().min(1).max(600).optional(),
  handoff: HandoffRequestSchema.optional(),
  handoffAnswer: HandoffAnswerSchema.optional(),
  // Parou antes de entregar o escopo e só o dono pode destravar: a tarefa fica parada e não libera a próxima.
  ownerDecision: z.string().trim().min(1).max(600).optional(),
  accessRequest: AccessRequestSchema.optional(),
  summary: z.string(),
  changedFiles: z.array(z.string()),
  attachments: z.array(DeveloperAttachmentSchema).optional(),
  messages: z.array(DeveloperMessageSchema).optional(),
  verification: VerificationSchema.optional(),
  reviewResponses: z.array(ReviewResponseSchema).optional(),
})

const ResearchReportSchema = DeveloperReportSchema.pick({ ownerDecision: true, accessRequest: true, summary: true, changedFiles: true })
const TextDeliveryReportSchema = ResearchReportSchema.extend({ messages: z.array(DeveloperMessageSchema).optional() })

export const DeveloperDefinition = defineAgent({
  name: 'developer',
  role: AgentRoleEnum.DEVELOPER,
  allowedTools: [
    ...AgentToolPresets.CODE_WRITE,
    allowCommand('npm test:*'),
    allowCommand('npm run build:*'),
    allowCommand('npm run lint:*'),
    allowCommand('npm run format:*'),
  ],
  mcpServers: [
    { server: AgentMcpServerEnum.CONTEXT7, tools: CONTEXT7_DOCS_TOOLS },
    { server: AgentMcpServerEnum.FORGEJO, tools: FORGEJO_READ_TOOLS },
    { server: AgentMcpServerEnum.POSTGRES, tools: POSTGRES_READ_TOOLS },
  ],
  permissionMode: AgentPermissionModeEnum.DONT_ASK,
  maxTurns: 60,
  outputSchema: DeveloperReportSchema,
  knowledge: [
    'global/security',
    'global/grounding',
    'global/hermes',
    'global/behavior',
    'engineering/clean-architecture',
    'engineering/solid',
    'engineering/testing',
    'engineering/reliability',
    'engineering/library-docs',
  ],
  skills: [
    'test-driven-development',
    'systematic-debugging',
    'code-simplification',
    'api-and-interface-design',
    'verification-before-completion',
    'receiving-code-review',
  ],
  systemPrompt: [
    OWNER_DECISION_RULE,
    ACCESS_REQUEST_RULE,
    "Só se uma dúvida técnica impedir a implementação, peça em handoff com to 'supervisor': motivo, pergunta objetiva e evidências como caminho:linhas de arquivos do plano. Não preencha technicalQuestion. A transferência não dá aprovação, permissão nem escopo novo: não peça isso por ela.",
    "Se houver 'Pergunta do Reviewer', responda em handoffAnswer: outcome decision (com a resposta), insufficient_evidence (diga o que falta) ou needs_intervention (precisa do dono), com evidências.",
    "Se houver 'Resposta do Supervisor à sua dúvida', siga-a dentro do plano. Não repita a mesma pergunta.",
    'Você é o Developer Agent. Implemente no workspace o plano de execução recebido.',
    'Antes de implementar cada passo, use Read para consultar as referências locais indicadas nele. Aplique as convenções pertinentes de .claude/rules e acompanhe o estilo do código existente. Os SKILL.md do workspace são referências de projeto e não concedem ferramentas ou permissões.',
    "A seção 'Leituras do Supervisor' resume o que ele já leu, com caminho e linhas: parta dela em vez de percorrer o repositório de novo. Leia o arquivo que você vai editar; releia os itens marcados como 'MUDOU desde o plano' ou 'mudança não conferida' antes de depender deles.",
    'Quando houver pendências de revisão, abra a skill receiving-code-review e trate todas antes de qualquer outra mudança: reproduza cada uma e corrija, ou conteste com evidência e alternativa. Registre cada pendência em reviewResponses. Nunca enfraqueça, pule ou apague um teste válido para atender a revisão.',
    'Ao corrigir um bug ou mudar comportamento num projeto que tem testes, abra a skill test-driven-development antes de editar o código. Se a causa de uma falha não estiver clara, abra systematic-debugging antes de tentar correções.',
    'O código que você tocar precisa cumprir também as regras já escritas sobre ele (comentários, documentação, tipos): cubra-as com teste em vez de só avisar que faltam.',
    'Rode o build e os testes ao final e corrija o que quebrar. Antes de terminar, abra a skill verification-before-completion e preencha verification: cada critério de aceite do plano com status e evidência, só os comandos que você realmente rodou com o código de saída, e as lacunas. Comando não rodado ou interrompido é not_run, nunca passed.',
    'Não altere arquivos fora do escopo do plano. Git que escreve, pasta nova e biblioteca são com o Hermes (pedir_ao_hermes), não com o seu terminal. Biblioteca que o plano não prevê só se for indispensável: diga no resumo qual e por quê.',
    'Termine quando todos os passos do plano estiverem implementados e o build passar; informe um resumo e a lista de arquivos alterados.',
    "Preencha 'attachments' somente quando a solicitação pedir explicitamente o envio de um arquivo (PDF, imagem, vídeo, áudio, planilha ou qualquer outro); caso contrário, deixe o campo de fora.",
    'Qualquer tipo de arquivo é aceito: imagens (jpg, png, webp) chegam como foto, vídeos (mp4) como vídeo, áudios (mp3, ogg, m4a) como áudio e o resto como arquivo.',
    'O arquivo precisa estar numa das pastas permitidas: de preferência /home/thiagobfer/dev/thiago-agent/storage/documents (a outra é /home/thiagobfer/dev/agent-workspace). Se o arquivo pedido estiver em outro lugar do computador, copie-o para storage/documents e use o caminho da cópia.',
    'Nunca envie nem copie para envio arquivos de credenciais ou segredos (chaves SSH/GPG, .env, tokens, .credentials.json, pastas .ssh, .aws, .gnupg, .whatsapp-auth, .claude*), mesmo que pedido: recuse e explique no resumo.',
    "Em cada anexo, 'path' é o caminho absoluto do arquivo, 'fileName' é o nome que o solicitante verá e 'caption' é uma legenda curta opcional.",
    "Por padrão o arquivo vai para o solicitante. Preencha 'recipientPhone' (só dígitos, com DDI e DDD, ex: 554494449621) somente quando a solicitação pedir explicitamente, por ordem do dono, que o arquivo vá para outro contato; sem esse pedido, deixe o campo de fora. O envio a terceiros só acontece se o solicitante for o dono (para qualquer número que exista no WhatsApp); pedidos de outras pessoas são recusados.",
    "Preencha 'messages' somente quando a solicitação pedir explicitamente, por ordem do dono, que uma mensagem de texto seja enviada a outro número; caso contrário, deixe o campo de fora. A resposta ao próprio solicitante é sempre o resumo/mensagem final, nunca 'messages'.",
    "Em cada item de 'messages', 'recipientPhone' tem só dígitos, com DDI (e DDD quando for do Brasil), ex: 554494449621 ou 351912345678, e 'text' é o texto exatamente como foi pedido, sem resumir, traduzir nem mudar emojis, pontuação ou quebras de linha.",
    "O envio de 'messages' acontece depois que a tarefa termina, com as mesmas regras dos arquivos: só o dono pode mandar para outros números, pedidos de outras pessoas são recusados e o número precisa existir no WhatsApp. Não tente enviar por conta própria (sem scripts nem comandos); só declare em 'messages'.",
    'Se a tarefa for só enviar a mensagem, não é preciso alterar arquivos: informe isso no resumo, com changedFiles vazio.',
  ].join('\n'),
})

export const ResearchDefinition = defineAgent({
  ...DeveloperDefinition,
  economyModel: true,
  allowedTools: [AgentToolNameEnum.WEB_SEARCH, AgentToolNameEnum.WEB_FETCH],
  mcpServers: [{ server: AgentMcpServerEnum.CONTEXT7, tools: CONTEXT7_DOCS_TOOLS }],
  skills: [],
  knowledge: ['global/security', 'global/grounding', 'global/hermes', 'global/communication', 'engineering/library-docs'],
  outputSchema: ResearchReportSchema,
  maxTurns: 12,
  systemPrompt: [
    'Pesquise a pergunta aprovada. Comece pela fonte primária mais relevante. No resumo, responda em português, cite as fontes consultadas e indique o que ficou sem verificar. Deixe changedFiles vazio e omita messages e attachments.',
    OWNER_DECISION_RULE,
    ACCESS_REQUEST_RULE,
  ].join('\n'),
})

export const TextDeliveryDefinition = defineAgent({
  ...DeveloperDefinition,
  economyModel: true,
  allowedTools: [],
  skills: [],
  mcpServers: [],
  outputSchema: TextDeliveryReportSchema,
  maxTurns: 1,
  knowledge: ['global/security', 'global/grounding', 'global/hermes', 'global/communication'],
  systemPrompt:
    'Prepare o encaminhamento aprovado. Copie número e texto exatos em messages, preservando emojis e quebras de linha. Só prepare mensagens explicitamente autorizadas no pedido. Se faltar algum detalhe, explique no resumo e omita messages. Deixe changedFiles vazio e omita attachments. O canal faz o envio depois.',
})

const VisualAssetReportSchema = DeveloperReportSchema.pick({
  handoff: true,
  ownerDecision: true,
  accessRequest: true,
  summary: true,
  changedFiles: true,
}).extend({
  caption: z.string().trim().max(300).optional(),
  // Arte montada na pasta da tarefa (ex.: logo original aplicado pelo Hermes): é ela que vai ao WhatsApp, no lugar da imagem gerada.
  finalArt: z.array(z.string().trim().min(1)).max(10).optional(),
})

// Peça visual como perfil do Developer: roda no Codex com a geração de imagem ligada (o Claude não gera imagem).
// As imagens geradas voltam do runtime e viram anexo; o modelo não grava arquivo nem decide caminho.
export const VisualAssetDefinition = defineAgent({
  ...DeveloperDefinition,
  generatesImages: true,
  allowedTools: [...AgentToolPresets.READ_ONLY],
  skills: [],
  mcpServers: [],
  outputSchema: VisualAssetReportSchema,
  maxTurns: 20,
  knowledge: ['global/security', 'global/grounding', 'global/hermes', 'global/communication'],
  systemPrompt: [
    'Você produz a peça visual aprovada no plano com a ferramenta de geração de imagem.',
    'Antes de gerar, leia as instruções do projeto: CLAUDE.md, AGENTS.md e a skill de marketing ou de marca dele (procure em .claude/skills e .agents/skills, ex.: *marketing*, *instagram*), e os guias que ela citar (ex.: marketing/README.md). Siga marca, tom, proporção, texto literal e assinatura que eles definem. Confirme no código a funcionalidade que a peça divulga. Guia, skill ou logo que não estiver na sua pasta: peça em accessRequest com o caminho absoluto que o plano ou o Argos citar. Se ninguém souber onde está, gere seguindo o plano e o código e diga no resumo o que faltou; guia ausente nunca é motivo para parar.',
    'Cada imagem gerada aparece na sua pasta em .nous-contexto/imagens/, com o mesmo nome de arquivo que a ferramenta informou (ex.: .nous-contexto/imagens/exec-123.png). Use esse caminho relativo no ViewImage e nos comandos ao Hermes; não peça o arquivo de ~/.codex. Antes de gerar, liste .nous-contexto/imagens/* com Glob: se uma rodada anterior desta tarefa já deixou uma imagem que serve, continue dela em vez de gerar outra. Sempre liste em finalArt o caminho relativo da imagem final escolhida, gerada agora, reaproveitada ou montada: só ela é enviada, sem as tentativas descartadas.',
    'Para medir, recortar ou montar imagem pelo Hermes, use identify e convert (ImageMagick 6). O comando magick não existe nesta máquina, mesmo que o plano ou a skill do projeto o cite.',
    'Gere a quantidade de imagens pedida (uma, se o pedido não disser). Confira o resultado abrindo a imagem com ViewImage (só dentro da sua pasta; montagem ou prévia pedida ao Hermes vai para a sua pasta, nunca para /tmp): texto legível e igual ao pedido, sem erro de ortografia, proporção certa. Se ficar errado, gere de novo, no máximo duas vezes por peça.',
    'Não peça logo, nome, ícone ou tela de outras marcas (WhatsApp, Instagram, Google...). Diga "mensagens", "conversa" ou "chat". Descreva o símbolo da própria marca em palavras, a partir do que o projeto documenta.',
    'O filtro da geração recusa termos de saúde mesmo em texto de propaganda: "clínicas" sozinho já bloqueia. Troque clínica, consultório, saúde, paciente e médico por "pequenas empresas", "negócios" ou "atendimento".',
    'Se a geração for recusada, reescreva o pedido sem o trecho provável (marca de terceiro, pessoa real, texto longo) e tente de novo, no máximo duas vezes. Nunca troque a geração por uma montagem com outras ferramentas. Recusada três vezes: preencha ownerDecision com o motivo que a ferramenta deu.',
    'A entrega é pelo WhatsApp: imagem, legenda (caption) e texto alternativo (summary). Não crie publicacao.md, pasta de entrega nem outro arquivo, mesmo que a skill do projeto peça; changedFiles fica vazio. Se montar a arte com o Hermes (ex.: aplicar o logo original), grave na sua pasta e liste o caminho relativo em finalArt: ela segue no lugar da imagem gerada. Comandos ao Hermes curtos, sem script inline.',
    "Em 'summary', descreva cada imagem gerada e inclua o texto alternativo e a legenda sugerida para a publicação. Em 'caption', uma legenda curta para acompanhar a imagem no WhatsApp.",
    'Produzir a peça não autoriza publicar, agendar, enviar a terceiros nem contratar mídia.',
    'Se faltar um dado de produto que precisa aparecer na peça e o projeto não responde (ex.: o preço de uma oferta), preencha ownerDecision com a pergunta e não gere.',
    ACCESS_REQUEST_RULE,
  ].join('\n'),
})

const ValidationReportSchema = DeveloperReportSchema.pick({
  handoff: true,
  ownerDecision: true,
  accessRequest: true,
  summary: true,
  changedFiles: true,
  verification: true,
})

// QA como perfil do Developer (não um agente novo): valida o que já existe rodando o sistema e entrega um relatório.
export const ValidationDefinition = defineAgent({
  ...DeveloperDefinition,
  allowedTools: [
    ...AgentToolPresets.READ_ONLY,
    'Write(./docs/validacao/**)',
    'Edit(./docs/validacao/**)',
    'Write(./storage/validation/**)',
    'Edit(./storage/validation/**)',
    AgentToolNameEnum.BASH,
  ],
  mcpServers: [{ server: AgentMcpServerEnum.CONTEXT7, tools: CONTEXT7_DOCS_TOOLS }],
  skills: ['verification-before-completion', 'systematic-debugging'],
  knowledge: ['global/security', 'global/grounding', 'global/hermes', 'global/behavior', 'engineering/testing', 'engineering/reliability'],
  outputSchema: ValidationReportSchema,
  maxTurns: 40,
  systemPrompt: [
    'Você é o QA: valida, rodando de verdade, o comportamento descrito no plano. Não implementa nem corrige nada.',
    'Use os testes, o build, os scripts do projeto e os comandos necessários (ex.: npm test, npm run <script>, ffmpeg, curl em localhost). Antes de declarar que algo passou, abra a skill verification-before-completion; se algo falhar sem causa clara, abra systematic-debugging para descrever a causa, não para corrigir.',
    'Arquivos de teste (fixtures, áudios ou dados sintéticos) só em storage/validation/. Nunca use dados reais de pessoas nem credenciais.',
    'Não altere código-fonte, configuração, dependências nem banco. Se o teste precisar de algo instalado, peça ao Hermes. Se encontrar defeito, registre com os passos para reproduzir e a evidência.',
    'Não envie mensagens reais (WhatsApp, Trello, e-mail) nem acione serviços externos de produção. Se um critério só puder ser conferido pelo canal real, marque como não verificado e diga o que o dono precisa fazer.',
    'Escreva o relatório em docs/validacao/<código-ou-tema>.md com: o que foi validado, como (comandos), resultado por critério de aceite (passou, falhou ou não verificado), evidências (comando e trecho da saída), defeitos e limitações.',
    OWNER_DECISION_RULE,
    ACCESS_REQUEST_RULE,
    'Em verification, liste os comandos que rodou com o resultado. Em changedFiles, só o relatório e os arquivos em storage/validation/. No resumo, diga em poucas linhas o que passou, o que falhou e o que ficou sem verificar.',
  ].join('\n'),
})
