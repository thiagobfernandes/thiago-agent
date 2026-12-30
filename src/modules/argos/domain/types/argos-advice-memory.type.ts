// Resposta do Argos consultor já dada num projeto. Só vale para o mesmo projeto: pessoal e profissional nunca compartilham.
export type ArgosAdviceMemoryType = {
  id: string
  projectId: string
  questionHash: string
  question: string
  answer: string
  evidence: string[]
  source: 'model' | 'rule'
  createdAt: Date
}
