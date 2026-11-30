import type {
  PatientListItem,
  PatientSharingStatus,
  PatientSituation,
} from "../../api/types";

export const situationLabels: Record<PatientSituation, string> = {
  EmAcompanhamento: "Em acompanhamento",
  NovoPaciente: "Novo paciente",
  Inativo: "Inativo",
};

export type SharingMark = Exclude<PatientSharingStatus, "Shared">;

export const sharingLabels: Record<SharingMark, string> = {
  AwaitingPatient: "Aguardando autorização",
  NotShared: "Sem compartilhamento",
};

export const sharingDescriptions: Record<SharingMark, string> = {
  AwaitingPatient:
    "O pedido de compartilhamento foi enviado e o paciente ainda não respondeu.",
  NotShared:
    "O paciente não compartilhou os dados com você e não há pedido em aberto.",
};

/**
 * Marca da linha quando o médico logado ainda não tem os dados do paciente. Com o
 * compartilhamento concedido, ou fora de sessão de médico (campo nulo), não há marca.
 */
export function getSharingMark(patient: PatientListItem): SharingMark | null {
  const status = patient.sharingStatus;
  return status === "AwaitingPatient" || status === "NotShared"
    ? status
    : null;
}

export type SituationFilter = "todos" | PatientSituation;

export const situationFilters: Array<{
  value: SituationFilter;
  label: string;
}> = [
  { value: "todos", label: "Todos" },
  { value: "EmAcompanhamento", label: "Em acompanhamento" },
  { value: "NovoPaciente", label: "Novos" },
];

function normalizeText(value: string) {
  return value
    .toLocaleLowerCase("pt-BR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/** Busca local sobre os campos presentes na projeção operacional da lista. */
export function matchesSearch(patient: PatientListItem, search: string) {
  const term = search.trim();
  if (!term) return true;

  const normalized = normalizeText(term);
  const digits = term.replace(/\D/g, "");
  if (normalizeText(patient.name).includes(normalized)) return true;
  if (digits.length >= 3) {
    if (patient.phone.replace(/\D/g, "").includes(digits)) return true;
  }
  return false;
}

export function filterPatients(
  patients: PatientListItem[],
  filter: SituationFilter,
  search: string,
) {
  return patients
    .filter((patient) => filter === "todos" || patient.situation === filter)
    .filter((patient) => matchesSearch(patient, search))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

export function countBySituation(patients: PatientListItem[]) {
  const counts: Record<PatientSituation, number> = {
    EmAcompanhamento: 0,
    NovoPaciente: 0,
    Inativo: 0,
  };
  for (const patient of patients) counts[patient.situation] += 1;
  return counts;
}
