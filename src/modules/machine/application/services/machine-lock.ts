// Um Hermes por vez neste processo (o app roda em instância única). Quem espera demais desiste sem ter executado nada.
export class MachineLock {
  private busy = false
  private readonly waiting: (() => void)[] = []

  async acquire(waitLimitMs: number): Promise<boolean> {
    if (!this.busy) {
      this.busy = true
      return true
    }
    return new Promise<boolean>((resolve) => {
      const grant = () => {
        clearTimeout(timeout)
        resolve(true)
      }
      const timeout = setTimeout(() => {
        this.waiting.splice(this.waiting.indexOf(grant), 1)
        resolve(false)
      }, waitLimitMs)
      this.waiting.push(grant)
    })
  }

  // Com alguém na fila a vez passa direto, sem abrir espaço para um terceiro entrar no meio.
  release(): void {
    const next = this.waiting.shift()
    if (next) next()
    else this.busy = false
  }
}
