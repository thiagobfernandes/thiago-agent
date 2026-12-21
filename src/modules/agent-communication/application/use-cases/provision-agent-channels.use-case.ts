import { Injectable } from '@nestjs/common'
import { UseCasePort } from '../../../../shared/application/ports/use-case.port.js'
import { createEnvironment } from '../../../../shared/infrastructure/configuration/environment.configuration.js'
import { AgentChannelPort } from '../../domain/ports/agent-channel.port.js'
import { AgentChannelInfoType } from '../../domain/types/agent-channel.type.js'
import { SlackEnvironmentSchema } from '../../infrastructure/slack/slack-environment.schema.js'

export type ChannelProjectType = { slug: string; isProfessional: boolean }

export type ProvisionAgentChannelsDTO = { dryRun: boolean; projects: ChannelProjectType[] }

export enum ChannelProvisioningActionEnum {
  REUSE = 'reuse',
  JOIN = 'join',
  CREATE = 'create',
}

export type ChannelProvisioningStepType = {
  name: string
  action: ChannelProvisioningActionEnum
  isPrivate: boolean
  channelId?: string
  projectSlug?: string
}

export const PROJECT_CHANNEL_PREFIX = 'project-'

// Idempotente: canal existente é reaproveitado (nunca renomeado nem arquivado); dry-run só lê.
@Injectable()
export class ProvisionAgentChannelsUseCase implements UseCasePort<ProvisionAgentChannelsDTO, ChannelProvisioningStepType[]> {
  private readonly environment = createEnvironment(SlackEnvironmentSchema)

  constructor(private readonly agentChannel: AgentChannelPort) {}

  async execute(provisionAgentChannelsDTO: ProvisionAgentChannelsDTO): Promise<ChannelProvisioningStepType[]> {
    const existingChannels = await this.agentChannel.listChannels()
    const plannedSteps = this.buildDesiredChannels(provisionAgentChannelsDTO.projects).map((desiredChannel) => planStep(desiredChannel, existingChannels))
    if (provisionAgentChannelsDTO.dryRun) return plannedSteps
    return this.applySteps(plannedSteps)
  }

  private buildDesiredChannels(channelProjects: ChannelProjectType[]): ChannelProvisioningStepType[] {
    const organizationalChannels = this.environment.SLACK_ORGANIZATIONAL_CHANNELS.split(',')
      .map((channelName) => channelName.trim())
      .filter(Boolean)
      .map((name) => ({ name, isPrivate: false, action: ChannelProvisioningActionEnum.CREATE }))
    const projectChannels = channelProjects.map((channelProject) => ({
      name: `${PROJECT_CHANNEL_PREFIX}${channelProject.slug}`,
      isPrivate: channelProject.isProfessional && this.environment.SLACK_PROFESSIONAL_CHANNELS_PRIVATE,
      projectSlug: channelProject.slug,
      action: ChannelProvisioningActionEnum.CREATE,
    }))
    return [...organizationalChannels, ...projectChannels]
  }

  private async applySteps(plannedSteps: ChannelProvisioningStepType[]): Promise<ChannelProvisioningStepType[]> {
    const appliedSteps: ChannelProvisioningStepType[] = []
    for (const plannedStep of plannedSteps) {
      appliedSteps.push(await this.applyStep(plannedStep))
    }
    return appliedSteps
  }

  private async applyStep(plannedStep: ChannelProvisioningStepType): Promise<ChannelProvisioningStepType> {
    if (plannedStep.action === ChannelProvisioningActionEnum.JOIN && plannedStep.channelId) await this.agentChannel.joinChannel(plannedStep.channelId)
    if (plannedStep.action !== ChannelProvisioningActionEnum.CREATE) return plannedStep
    const agentChannelInfo = await this.agentChannel.createChannel(plannedStep.name, plannedStep.isPrivate)
    return { ...plannedStep, channelId: agentChannelInfo.id }
  }
}

function planStep(desiredChannel: ChannelProvisioningStepType, existingChannels: AgentChannelInfoType[]): ChannelProvisioningStepType {
  const existingChannel = existingChannels.find((agentChannelInfo) => agentChannelInfo.name === desiredChannel.name)
  if (!existingChannel) return desiredChannel
  if (desiredChannel.isPrivate && !existingChannel.isPrivate)
    throw new Error('Canal profissional existente é público. Verifique a privacidade antes de vincular.')
  // Canal privado em que o bot não está não aparece na listagem: se aparece, o bot já é membro.
  const action = existingChannel.isMember || existingChannel.isPrivate ? ChannelProvisioningActionEnum.REUSE : ChannelProvisioningActionEnum.JOIN
  return { ...desiredChannel, action, channelId: existingChannel.id, isPrivate: existingChannel.isPrivate }
}
