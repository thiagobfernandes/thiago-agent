export enum MachineOperationStatusEnum {
  // Esperando o "sim" do dono: nada foi executado.
  AWAITING_OWNER = 'awaiting_owner',
  // Começou. Sem `finishedAt` depois de uma queda, não dá para saber o que ficou feito.
  RUNNING = 'running',
  COMPLETED = 'completed',
  FAILED = 'failed',
  DECLINED = 'declined',
}
