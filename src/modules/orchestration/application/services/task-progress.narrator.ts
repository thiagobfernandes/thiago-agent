// Junta "um agente terminou" com "o próximo começou" numa mensagem só: cada passagem de mão vira um aviso, não dois.
export class TaskProgressNarrator {
  private held: string[] = []

  constructor(
    private readonly send: (text: string) => Promise<unknown>,
    private readonly taskCode?: string,
  ) {}

  hold(text: string | undefined): void {
    if (text) this.held.push(text)
  }

  async tell(text: string): Promise<void> {
    this.hold(text)
    await this.flush()
  }

  async flush(): Promise<void> {
    if (!this.held.length) return
    const text = this.held.join('\n')
    this.held = []
    await this.send(this.taskCode ? `[${this.taskCode}] ${text}` : text)
  }
}
