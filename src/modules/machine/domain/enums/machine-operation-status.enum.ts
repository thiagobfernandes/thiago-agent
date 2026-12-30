export enum MachineOperationStatusEnum {
  // Só em registros até 30/12/2026, quando o pedido da equipe ainda esperava o "sim" do dono. Nada foi executado.
  AWAITING_OWNER = 'awaiting_owner',
  // Começou. Sem `finishedAt` depois de uma queda, não dá para saber o que ficou feito.
  RUNNING = 'running',
  COMPLETED = 'completed',
  FAILED = 'failed',
  // Idem: o dono recusou.
  DECLINED = 'declined',
}
