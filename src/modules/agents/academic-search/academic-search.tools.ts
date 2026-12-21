import { z } from 'zod'
import { defineAgentTool } from '../../../shared/agent-kit/domain/agent-tool.js'
import { findWorkByDoi, searchWorks } from './academic-search.client.js'

const DEFAULT_RESULTS = 5
const MAX_RESULTS = 10

const SearchWorksTool = defineAgentTool({
  name: 'search_works',
  description:
    'Busca trabalhos acadêmicos (artigos, livros, teses) no OpenAlex. Devolve título, autores, ano, veículo, DOI, citações, se foi retratado e o resumo. Use termos em inglês.',
  input: {
    query: z.string().min(3).max(300),
    fromYear: z.number().int().min(1900).max(2100).optional(),
    limit: z.number().int().min(1).max(MAX_RESULTS).default(DEFAULT_RESULTS),
  },
  handle: async (searchWorksInput) => ({ source: 'OpenAlex', works: await searchWorks(searchWorksInput) }),
})

const FindWorkByDoiTool = defineAgentTool({
  name: 'find_work_by_doi',
  description: 'Consulta no Crossref o registro de um DOI, para conferir se a referência existe, se título, autor e ano batem e se há retratação ou correção.',
  input: { doi: z.string().min(6).max(200) },
  handle: async ({ doi }) => ({ source: 'Crossref', work: (await findWorkByDoi(doi)) ?? 'DOI não encontrado' }),
})

// Só leitura e sem login: rodam no próprio processo, sem subir um servidor MCP externo.
export const ACADEMIC_SEARCH_TOOLS = [SearchWorksTool, FindWorkByDoiTool]
