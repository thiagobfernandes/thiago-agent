export type AnswerProjectQuestionDTO = {
  question: string
  // Canal de um projeto: a resposta fica restrita a ele.
  scopeChannelId?: string
}
