// Rotas de Meu perfil. O índice é a visão geral de leitura; a edição é uma tela à parte,
// como "Editar cadastro" do paciente; Disponibilidade e Convênios só existem para quem
// atende como médico na clínica do contexto.
export const profileSettingsPath = "/app/configuracoes/perfil";
export const profileEditPath = `${profileSettingsPath}/editar`;
export const profileAvailabilityPath = `${profileSettingsPath}/disponibilidade`;
export const profilePlansPath = `${profileSettingsPath}/convenios`;
