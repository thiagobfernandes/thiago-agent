import type { ApplicationRestartResultType } from '../types/application-restart-result.type.js'

export abstract class SelfDeployerPort {
  abstract deploy(branch: string): Promise<ApplicationRestartResultType>
  // Resultado do último deploy concluído, lido uma vez só (o aviso de "on-line" leva ao dono e apaga).
  abstract consumeLastResult(): Promise<string | undefined>
}
