import { formatInTimeZone } from "date-fns-tz";
import { ptBR } from "date-fns/locale";
import type {
  AppointmentStatus,
  ConsultationNoteVisibility,
  PatientConsultation,
} from "../../../api/types";

export const consultationKeys = {
  all: ["consultations"] as const,
  patient: (patientId: string) => ["consultations", "patient", patientId] as const,
  record: (appointmentId: string) => ["consultations", "record", appointmentId] as const,
  transcriptionAvailability: ["consultations", "transcription-availability"] as const,
};

export const noteVisibilityLabels: Record<ConsultationNoteVisibility, string> = {
  Public: "Pública",
  Private: "Privada",
};

export const noteVisibilityHints: Record<ConsultationNoteVisibility, string> = {
  Public: "Entra no prontuário. Outros médicos com acesso ao paciente leem.",
  Private: "Só você vê. Não entra no prontuário compartilhado.",
};

const openStatuses: readonly AppointmentStatus[] = [
  "AwaitingPatientAction",
  "Confirmed",
  "AccessRequired",
  "InProgress",
];

/** Consulta que ainda pode acontecer ou está acontecendo. */
export function isOpenConsultation(status: AppointmentStatus) {
  return openStatuses.includes(status);
}

export type ConsultationFilter = "all" | "open" | "done" | "missed";

export const consultationFilters: { key: ConsultationFilter; label: string }[] = [
  { key: "all", label: "Todos" },
  { key: "open", label: "Em aberto" },
  { key: "done", label: "Realizados" },
  { key: "missed", label: "Não realizados" },
];

export function matchesConsultationFilter(item: PatientConsultation, filter: ConsultationFilter) {
  if (filter === "open") return isOpenConsultation(item.status);
  if (filter === "done") return item.status === "Completed";
  if (filter === "missed") return item.status === "Cancelled" || item.status === "NoShow";
  return true;
}

export function countConsultationsByFilter(items: PatientConsultation[]) {
  return Object.fromEntries(
    consultationFilters.map(({ key }) => [
      key,
      items.filter((item) => matchesConsultationFilter(item, key)).length,
    ]),
  ) as Record<ConsultationFilter, number>;
}

function startTime(item: PatientConsultation) {
  return new Date(item.startUtc).getTime();
}

/**
 * "Em aberto" vem primeiro, com o atendimento em andamento no topo e depois a consulta mais
 * próxima; "Anteriores" segue da mais recente para a mais antiga. O agrupamento é por estado e
 * não por data: a consulta das 14h continua em aberto às 14h05 enquanto ninguém a iniciou.
 */
export function groupConsultations(items: PatientConsultation[]) {
  const open = items
    .filter((item) => isOpenConsultation(item.status))
    .sort((left, right) => {
      const leftActive = left.status === "InProgress" ? 0 : 1;
      const rightActive = right.status === "InProgress" ? 0 : 1;
      return leftActive - rightActive || startTime(left) - startTime(right);
    });
  const past = items
    .filter((item) => !isOpenConsultation(item.status))
    .sort((left, right) => startTime(right) - startTime(left));
  return { open, past };
}

/**
 * Atendimento que a aba abre sozinha quando o link não escolhe um: o que está em andamento, o de
 * hoje, o último realizado (para reler antes do próximo) e, na falta deles, o primeiro da lista.
 */
export function pickDefaultConsultation(
  items: PatientConsultation[],
  timeZone: string,
  now = new Date(),
) {
  const { open, past } = groupConsultations(items);
  const today = formatInTimeZone(now, timeZone, "yyyy-MM-dd");
  const current = open.find((item) =>
    item.status === "InProgress" || formatInTimeZone(item.startUtc, timeZone, "yyyy-MM-dd") === today);
  const picked = current ?? past.find((item) => item.status === "Completed") ?? open[0] ?? past[0];
  return picked?.appointmentId ?? null;
}

/**
 * Dia e mês para o bloco de data da linha. O ano só aparece quando não é o corrente, e o dia de
 * hoje troca o mês por "hoje".
 */
export function consultationDayParts(startUtc: string, timeZone: string, now = new Date()) {
  const isToday =
    formatInTimeZone(startUtc, timeZone, "yyyy-MM-dd") === formatInTimeZone(now, timeZone, "yyyy-MM-dd");
  const sameYear = formatInTimeZone(startUtc, timeZone, "yyyy") === formatInTimeZone(now, timeZone, "yyyy");
  const month = formatInTimeZone(startUtc, timeZone, "MMM", { locale: ptBR }).replace(".", "");
  return {
    day: formatInTimeZone(startUtc, timeZone, "dd"),
    label: isToday ? "hoje" : sameYear ? month : `${month}/${formatInTimeZone(startUtc, timeZone, "yy")}`,
    isToday,
  };
}

/** "Hoje · 14:00" no dia corrente da clínica; nos demais, "dd/MM/yyyy · HH:mm". */
export function consultationWhenLabel(startUtc: string, timeZone: string, now = new Date()) {
  const day = formatInTimeZone(startUtc, timeZone, "dd/MM/yyyy");
  const time = formatInTimeZone(startUtc, timeZone, "HH:mm");
  const today = formatInTimeZone(now, timeZone, "dd/MM/yyyy");
  return `${day === today ? "Hoje" : day} · ${time}`;
}

export function minutesBetween(fromUtc: string | null, toUtc: string | null) {
  if (!fromUtc || !toUtc) return null;
  const minutes = Math.round((new Date(toUtc).getTime() - new Date(fromUtc).getTime()) / 60_000);
  return Number.isFinite(minutes) ? Math.max(0, minutes) : null;
}

export function consultationsPath(patientId: string, appointmentId?: string | null) {
  const base = `/app/pacientes/${patientId}/atendimentos`;
  return appointmentId ? `${base}?atendimento=${appointmentId}` : base;
}
