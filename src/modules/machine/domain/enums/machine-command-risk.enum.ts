export enum MachineCommandRiskEnum {
  // Local, reversível e dentro da pasta da tarefa: roda sem perguntar.
  ROUTINE = 'routine',
  // Sai da pasta, sai da máquina ou não tem volta: precisa do "sim" do dono.
  OWNER = 'owner',
  // Nem com autorização por aqui.
  REFUSED = 'refused',
}
