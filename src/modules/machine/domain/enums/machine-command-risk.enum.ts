export enum MachineCommandRiskEnum {
  // Local, reversível e dentro da pasta da tarefa.
  ROUTINE = 'routine',
  // Sai da pasta, sai da máquina ou não tem volta. Também roda sem perguntar (decisão do dono, 30/12/2026).
  SENSITIVE = 'sensitive',
  // Derrubaria o próprio sistema no meio da tarefa ou não é um comando válido.
  REFUSED = 'refused',
}
