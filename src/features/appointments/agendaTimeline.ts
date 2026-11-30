import { formatInTimeZone } from "date-fns-tz";
import type {
  Appointment,
  AppointmentStatus,
  AppointmentType,
  AvailabilityBlockedPeriod,
  AvailabilitySlot,
} from "../../api/types";
import {
  isAppointmentCancelled,
  isAppointmentCompleted,
  isAppointmentConfirmed,
  isAppointmentInProgress,
} from "./appointmentStatus";

export type TimelineTone = "confirmed" | "pending" | "done" | "canceled";
export type TypeFilter = "all" | AppointmentType;

export function appointmentTimelineTone(
  status: AppointmentStatus,
): TimelineTone {
  if (isAppointmentConfirmed(status) || isAppointmentInProgress(status)) {
    return "confirmed";
  }
  if (isAppointmentCompleted(status)) return "done";
  if (isAppointmentCancelled(status)) return "canceled";
  return "pending";
}

export interface TimelineBase {
  key: string;
  start: string;
  end: string;
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
}

export type TimelineRow =
  | (TimelineBase & {
      kind: "appointment";
      appointment: Appointment;
      tone: TimelineTone;
    })
  /** Consulta escondida pelo filtro de tipo: o horário segue ocupado. */
  | (TimelineBase & { kind: "hidden"; type: AppointmentType })
  | (TimelineBase & { kind: "free"; slot: AvailabilitySlot })
  /** Período bloqueado na agenda do médico (ausência parcial do dia). */
  | (TimelineBase & { kind: "blocked" })
  | (TimelineBase & { kind: "break" });

function toMinutes(time: string) {
  const match = /^(\d{2}):(\d{2})/.exec(time);
  if (!match) return Number.NaN;
  return Number(match[1]) * 60 + Number(match[2]);
}

function formatMinutes(minutes: number) {
  const normalized = Math.max(0, Math.round(minutes));
  return `${String(Math.floor(normalized / 60)).padStart(2, "0")}:${String(
    normalized % 60,
  ).padStart(2, "0")}`;
}

function localTime(instant: string, timeZone: string) {
  return formatInTimeZone(instant, timeZone, "HH:mm");
}

function overlaps(first: TimelineBase, second: TimelineBase) {
  return (
    first.startMinutes < second.endMinutes &&
    second.startMinutes < first.endMinutes
  );
}

function byStart(first: TimelineRow, second: TimelineRow) {
  if (first.startMinutes !== second.startMinutes) {
    return first.startMinutes - second.startMinutes;
  }
  // No mesmo horário, a consulta vem antes da faixa que a contém.
  return first.kind === "free" || first.kind === "break" || first.kind === "blocked"
    ? 1
    : -1;
}

/**
 * Monta a linha do tempo do dia a partir das consultas reais e dos horários
 * livres do médico. Lacunas entre um item e o seguinte viram um intervalo.
 *
 * O filtro de tipo nunca apaga o horário: a consulta escondida vira uma faixa
 * "ocupado", para o dia não parecer mais vago do que é. Período bloqueado vira
 * uma faixa própria; consulta marcada antes do bloqueio continua aparecendo.
 */
export function buildDayTimeline({
  appointments,
  slots,
  blockedPeriods = [],
  dayBlocked = false,
  timeZone,
  typeFilter = "all",
}: {
  appointments: Appointment[];
  slots: AvailabilitySlot[];
  blockedPeriods?: AvailabilityBlockedPeriod[];
  /** Dia inteiro bloqueado: as lacunas entre consultas não são intervalo de atendimento. */
  dayBlocked?: boolean;
  timeZone: string;
  typeFilter?: TypeFilter;
}): TimelineRow[] {
  const appointmentRows = appointments
    .map((appointment): TimelineRow => {
      const start = localTime(appointment.startUtc, timeZone);
      const end = localTime(appointment.endUtc, timeZone);
      const startMinutes = toMinutes(start);
      const endMinutes = Math.max(toMinutes(end), startMinutes);
      const base = {
        key: appointment.id,
        start,
        end,
        startMinutes,
        endMinutes,
        durationMinutes: endMinutes - startMinutes,
      };
      return typeFilter === "all" || appointment.type === typeFilter
        ? {
            ...base,
            kind: "appointment",
            appointment,
            tone: appointmentTimelineTone(appointment.status),
          }
        : { ...base, kind: "hidden", type: appointment.type };
    })
    .filter((row) => Number.isFinite(row.startMinutes));

  const freeRows = slots
    .map((slot): TimelineRow => {
      const start = slot.label || localTime(slot.startUtc, timeZone);
      const end = localTime(slot.endUtc, timeZone);
      const startMinutes = toMinutes(start);
      const endMinutes = Math.max(toMinutes(end), startMinutes);
      return {
        kind: "free",
        key: `free-${slot.startUtc}`,
        slot,
        start,
        end,
        startMinutes,
        endMinutes,
        durationMinutes: endMinutes - startMinutes,
      };
    })
    .filter(
      (row) =>
        Number.isFinite(row.startMinutes) &&
        !appointmentRows.some((appointment) => overlaps(appointment, row)),
    );

  const blockedRows = blockedPeriods
    .map((period): TimelineRow => {
      const start = period.startLocal.slice(0, 5);
      const end = period.endLocal.slice(0, 5);
      const startMinutes = toMinutes(start);
      const endMinutes = Math.max(toMinutes(end), startMinutes);
      return {
        kind: "blocked",
        key: `blocked-${start}-${end}`,
        start,
        end,
        startMinutes,
        endMinutes,
        durationMinutes: endMinutes - startMinutes,
      };
    })
    .filter((row) => Number.isFinite(row.startMinutes));

  const rows = [...appointmentRows, ...blockedRows, ...freeRows].sort(byStart);

  // Intervalo é a lacuna depois do fim mais tardio até aqui, não do item anterior: uma
  // consulta dentro de uma faixa bloqueada não pode abrir um "intervalo" no meio dela.
  const withBreaks: TimelineRow[] = [];
  let coveredUntil = Number.NEGATIVE_INFINITY;
  for (const row of rows) {
    if (!dayBlocked && withBreaks.length > 0 && row.startMinutes > coveredUntil) {
      withBreaks.push({
        kind: "break",
        key: `break-${coveredUntil}-${row.startMinutes}`,
        start: formatMinutes(coveredUntil),
        end: formatMinutes(row.startMinutes),
        startMinutes: coveredUntil,
        endMinutes: row.startMinutes,
        durationMinutes: row.startMinutes - coveredUntil,
      });
    }
    withBreaks.push(row);
    coveredUntil = Math.max(coveredUntil, row.endMinutes);
  }

  return withBreaks;
}

export interface DayStats {
  total: number;
  teleconsultations: number;
  pending: number;
  completed: number;
}

/** Resumo do dia do médico ativo; independe do filtro de tipo (handoff). */
export function getDayStats(appointments: Appointment[]): DayStats {
  const active = appointments.filter(
    (appointment) => appointmentTimelineTone(appointment.status) !== "canceled",
  );
  return {
    total: active.length,
    teleconsultations: active.filter(
      (appointment) => appointment.type === "Teleconsultation",
    ).length,
    pending: appointments.filter(
      (appointment) => appointmentTimelineTone(appointment.status) === "pending",
    ).length,
    completed: appointments.filter(
      (appointment) => appointmentTimelineTone(appointment.status) === "done",
    ).length,
  };
}

/** Horários ainda agendáveis: a faixa "ocupado" do filtro nunca conta. */
export function countFreeSlots(rows: TimelineRow[]) {
  return rows.filter((row) => row.kind === "free").length;
}
