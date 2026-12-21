export abstract class OutboxTriggerPort {
  abstract trigger(): Promise<void>
}
