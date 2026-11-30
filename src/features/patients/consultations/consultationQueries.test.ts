import { describe, expect, test } from "vitest";
import type { AppointmentStatus, PatientConsultation } from "../../../api/types";
import {
  consultationDayParts,
  consultationWhenLabel,
  consultationsPath,
  countConsultationsByFilter,
  groupConsultations,
  matchesConsultationFilter,
  minutesBetween,
  pickDefaultConsultation,
} from "./consultationQueries";

function consultation(id: string, status: AppointmentStatus, startUtc: string): PatientConsultation {
  return {
    appointmentId: id,
    patientId: "p",
    doctorUserId: "d",
    doctorName: "Dra. Helena Duarte",
    isOwn: true,
    startUtc,
    endUtc: startUtc,
    type: "InPerson",
    status,
    healthcarePlanName: null,
    schedulingNotes: null,
    checkInAtUtc: null,
    actualStartUtc: null,
    actualEndUtc: null,
    hasTranscript: false,
    hasManualRecord: false,
    savedPointsCount: 0,
    notesCount: 0,
  };
}

const items = [
  consultation("futura", "AwaitingPatientAction", "2026-12-15T12:30:00Z"),
  consultation("hoje", "Confirmed", "2026-11-29T17:00:00Z"),
  consultation("andamento", "InProgress", "2026-11-28T13:00:00Z"),
  consultation("realizada", "Completed", "2026-11-10T13:00:00Z"),
  consultation("antiga", "Completed", "2026-10-22T19:00:00Z"),
  consultation("cancelada", "Cancelled", "2026-11-03T12:00:00Z"),
  consultation("faltou", "NoShow", "2026-10-08T18:00:00Z"),
];

describe("aba Atendimentos", () => {
  test("agrupa por estado: em andamento no topo, depois a mais próxima; anteriores da mais recente", () => {
    const { open, past } = groupConsultations(items);

    expect(open.map((item) => item.appointmentId)).toEqual(["andamento", "hoje", "futura"]);
    expect(past.map((item) => item.appointmentId)).toEqual([
      "realizada",
      "cancelada",
      "antiga",
      "faltou",
    ]);
  });

  test("abre sozinha o atendimento em andamento, depois o de hoje, depois o último realizado", () => {
    const zone = "America/Sao_Paulo";
    const now = new Date("2026-11-29T15:00:00Z");
    const without = (...ids: string[]) => items.filter((item) => !ids.includes(item.appointmentId));

    expect(pickDefaultConsultation(items, zone, now)).toBe("andamento");
    expect(pickDefaultConsultation(without("andamento"), zone, now)).toBe("hoje");
    // Sem nada para hoje, vale reler o último atendimento realizado, não a consulta futura.
    expect(pickDefaultConsultation(without("andamento", "hoje"), zone, now)).toBe("realizada");
    expect(pickDefaultConsultation(without("andamento", "hoje", "realizada", "antiga"), zone, now))
      .toBe("futura");
    expect(pickDefaultConsultation([items[5]], zone, now)).toBe("cancelada");
    expect(pickDefaultConsultation([], zone, now)).toBeNull();
  });

  test("bloco de data mostra dia e mês, hoje no dia corrente e o ano só quando é outro", () => {
    const zone = "America/Sao_Paulo";
    const now = new Date("2026-11-29T15:00:00Z");

    expect(consultationDayParts("2026-11-29T17:00:00Z", zone, now)).toEqual({ day: "29", label: "hoje", isToday: true });
    expect(consultationDayParts("2026-10-22T19:00:00Z", zone, now)).toEqual({ day: "22", label: "out", isToday: false });
    expect(consultationDayParts("2025-03-05T13:00:00Z", zone, now)).toEqual({ day: "05", label: "mar/25", isToday: false });
    // 01:30 UTC ainda é o dia anterior em São Paulo.
    expect(consultationDayParts("2026-11-30T01:30:00Z", zone, now).isToday).toBe(true);
  });

  test("filtra e conta por filtro", () => {
    expect(countConsultationsByFilter(items)).toEqual({ all: 7, open: 3, done: 2, missed: 2 });
    expect(items.filter((item) => matchesConsultationFilter(item, "missed")).map((item) => item.appointmentId))
      .toEqual(["cancelada", "faltou"]);
  });

  test("mostra Hoje no dia corrente da clínica e a data nos demais", () => {
    const now = new Date("2026-11-29T15:00:00Z");

    expect(consultationWhenLabel("2026-11-29T17:00:00Z", "America/Sao_Paulo", now)).toBe("Hoje · 14:00");
    expect(consultationWhenLabel("2026-11-10T13:00:00Z", "America/Sao_Paulo", now)).toBe("10/11/2026 · 10:00");
    // 01:30 UTC do dia 30 ainda é dia 29 em São Paulo.
    expect(consultationWhenLabel("2026-11-30T01:30:00Z", "America/Sao_Paulo", now)).toBe("Hoje · 22:30");
  });

  test("calcula a duração e monta o caminho da aba", () => {
    expect(minutesBetween("2026-11-10T13:04:00Z", "2026-11-10T13:31:00Z")).toBe(27);
    expect(minutesBetween(null, "2026-11-10T13:31:00Z")).toBeNull();
    expect(consultationsPath("p1")).toBe("/app/pacientes/p1/atendimentos");
    expect(consultationsPath("p1", "a1")).toBe("/app/pacientes/p1/atendimentos?atendimento=a1");
  });
});
