import type { ArgosOutputType } from '../../../agents/index.js'
import type { ArgosProviderEnum } from '../enums/argos-provider.enum.js'
import type { ArgosSubjectType, ArgosUsageType } from '../types/argos-review.type.js'

export type ReviewProviderCapabilitiesType = { evaluatesContent: boolean; reportsCostUsd: boolean; cancelable: boolean }

export type ReviewProviderResultType = { output: ArgosOutputType; usage: ArgosUsageType }

export abstract class ReviewProviderPort {
  abstract readonly name: ArgosProviderEnum
  abstract readonly capabilities: ReviewProviderCapabilitiesType
  // A mensagem de acompanhamento e o consumo vêm na mesma chamada: outra chamada só para isso gastaria tokens à toa.
  abstract evaluate(argosSubject: ArgosSubjectType, abortController: AbortController): Promise<ReviewProviderResultType>
}
