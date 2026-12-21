import type { ApplicationRestartResultType } from '../types/application-restart-result.type.js'

export abstract class ApplicationRestarterPort {
  abstract restart(): Promise<ApplicationRestartResultType>
}
