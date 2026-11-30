/**
 * RQE (Registro de Qualificação de Especialista): o número que o CRM dá à especialidade
 * do médico. Só existe para quem tem título de especialista, por isso é sempre opcional.
 * O limite e a regra de só números espelham `UserClinic.MaxRqeLength` no backend.
 */
export const rqeMaxLength = 10;

export const rqeHint = "Registro de Qualificação de Especialista. Deixe em branco se não tiver.";

export const rqeWithoutSpecialtyMessage = "Selecione a especialidade a que o RQE se refere.";

/** Fica só com os dígitos: quem cola "RQE nº 12.345" termina com "12345". */
export function normalizeRqe(value: string) {
  return value.replace(/\D/g, "").slice(0, rqeMaxLength);
}
