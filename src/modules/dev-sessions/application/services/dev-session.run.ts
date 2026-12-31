type PendingAnswerType = (text: string | undefined) => void

// Uma rodada em andamento: o que está esperando o dono, o que chegou no meio e como interromper.
export class DevSessionRun {
  readonly abortController = new AbortController()
  readonly startedAt = Date.now()
  toolCalls = 0
  lastTool?: string
  discardedMessages = 0
  private queuedTexts: string[] = []
  private pendingAnswer?: PendingAnswerType
  private lastRequest: Promise<unknown> = Promise.resolve()

  get isWaitingOwner(): boolean {
    return Boolean(this.pendingAnswer)
  }

  recordTool(toolName: string): void {
    this.toolCalls++
    this.lastTool = toolName
  }

  answer(text: string): void {
    const { pendingAnswer } = this
    this.pendingAnswer = undefined
    pendingAnswer?.(text)
  }

  enqueue(text: string): void {
    this.queuedTexts.push(text)
  }

  takeQueued(): string[] {
    const { queuedTexts } = this
    this.queuedTexts = []
    return queuedTexts
  }

  // Descarta só o que já estava na fila: mensagem que chegar depois do "para" é pedido novo e roda em seguida.
  interrupt(): void {
    this.discardedMessages += this.takeQueued().length
    this.abortController.abort()
    const { pendingAnswer } = this
    this.pendingAnswer = undefined
    pendingAnswer?.(undefined)
  }

  // Ferramentas em paralelo podem pedir ao mesmo tempo: uma pergunta por vez, para o "sim" valer só para a que ele leu.
  // undefined quando a rodada foi interrompida antes da resposta.
  waitOwner(sendRequest: () => Promise<void>): Promise<string | undefined> {
    const request = this.lastRequest.then(() => this.askOwner(sendRequest))
    this.lastRequest = request.catch(() => undefined)
    return request
  }

  // A espera só é aberta depois do envio: mensagem que ele mandou antes de ver a pergunta não pode virar autorização.
  private async askOwner(sendRequest: () => Promise<void>): Promise<string | undefined> {
    if (this.abortController.signal.aborted) return undefined
    await sendRequest()
    if (this.abortController.signal.aborted) return undefined
    return new Promise((resolve) => {
      this.pendingAnswer = resolve
    })
  }
}
