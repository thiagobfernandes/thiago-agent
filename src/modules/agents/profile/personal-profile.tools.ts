import { Injectable } from '@nestjs/common'
import { z } from 'zod'
import { AgentCustomToolType, defineAgentTool } from '../../../shared/agent-kit/domain/agent-tool.js'
import { FindProfileEntriesUseCase, FindProfileSummaryUseCase, MAX_PROFILE_ENTRIES_PER_READ, ProfileEntryType } from '../../profile/index.js'

export const PROFILE_SUMMARY_TOOL_NAME = 'perfil_sumario'
export const PROFILE_READ_TOOL_NAME = 'perfil_ler'

const EMPTY_PROFILE_NOTICE = 'Nenhum plano pessoal cadastrado. Diga que não tem essa informação; não invente.'
const STATUS_NOTICE =
  'O status diz o que cada bloco é: intenção, análise, proposta ou exemplo. Proposta e exemplo não são realização, e progresso_confirmado vazio quer dizer que nada foi confirmado. Ao responder sobre tempo, diga que o plano é da data-base.'

// Só leitura e no próprio processo; a pasta do perfil é protegida no hook de segredo, então Read/Grep não chegam nela.
@Injectable()
export class PersonalProfileTools {
  constructor(
    private readonly findProfileSummary: FindProfileSummaryUseCase,
    private readonly findProfileEntries: FindProfileEntriesUseCase,
  ) {}

  build(): AgentCustomToolType[] {
    return [this.buildSummaryTool(), this.buildReadTool()] as AgentCustomToolType[]
  }

  private buildSummaryTool() {
    return defineAgentTool({
      name: PROFILE_SUMMARY_TOOL_NAME,
      description:
        'Sumário do plano pessoal do dono (motivações, mestrado, carreira, estudos, negócio, roteiro): id, capítulo, título, tipo, status e as perguntas que cada bloco responde. Comece por aqui e depois leia os blocos com perfil_ler.',
      input: {},
      handle: async () => {
        const profileSummaryOutputDTO = await this.findProfileSummary.execute()
        if (profileSummaryOutputDTO.items.length === 0) return EMPTY_PROFILE_NOTICE
        return {
          aviso: STATUS_NOTICE,
          versoes: profileSummaryOutputDTO.versions,
          dataBase: profileSummaryOutputDTO.baseDates,
          blocos: profileSummaryOutputDTO.items,
        }
      },
    })
  }

  private buildReadTool() {
    return defineAgentTool({
      name: PROFILE_READ_TOOL_NAME,
      description: `Lê o texto completo de blocos do plano pessoal do dono, pelos ids do sumário (até ${MAX_PROFILE_ENTRIES_PER_READ}) ou por um capítulo inteiro.`,
      input: {
        ids: z.array(z.string().min(1).max(20)).max(MAX_PROFILE_ENTRIES_PER_READ).optional(),
        capitulo: z.string().min(1).max(120).optional(),
      },
      handle: async ({ ids, capitulo }) => {
        const profileEntries = await this.findProfileEntries.execute({ ids, chapter: capitulo })
        if (profileEntries.length === 0) return 'Nenhum bloco com esses ids ou capítulo. Confira no perfil_sumario.'
        return { aviso: STATUS_NOTICE, blocos: profileEntries.map((profileEntry) => mapProfileBlock(profileEntry)) }
      },
    })
  }
}

function mapProfileBlock(profileEntry: ProfileEntryType) {
  return {
    id: profileEntry.id,
    capitulo: profileEntry.chapter,
    titulo: profileEntry.title,
    tipo: profileEntry.kind,
    status: profileEntry.status,
    dataBase: profileEntry.baseDate,
    semanas: profileEntry.weeks,
    progresso_confirmado: profileEntry.confirmedProgress ?? null,
    texto: profileEntry.text,
    fontes: profileEntry.sources,
  }
}
