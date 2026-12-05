import type { AvailabilityDay } from "../../api/types";
import {
  getCalendarAvailabilityState,
  getDateOnlyInTimeZone,
} from "./calendarAvailability";

const slot = {
  startUtc: "2026-08-10T12:00:00Z",
  endUtc: "2026-08-10T12:30:00Z",
  label: "09:00",
};
const unavailableCases: Array<
  [AvailabilityDay["status"], AvailabilityDay["slots"], string, boolean]
> = [
  ["Available", [], "sem horários", true],
  ["Full", [], "sem horários", true],
  ["Blocked", [], "bloqueado", false],
  ["NoSchedule", [], "sem agenda", false],
];

function state(
  availability: AvailabilityDay | undefined,
  clinicToday = "2026-08-10",
) {
  return getCalendarAvailabilityState({
    date: availability?.date ?? "2026-08-10",
    availability,
    clinicToday,
    selectedDate: "2026-08-10",
  });
}

test("habilita e seleciona somente data disponível com slot real", () => {
  expect(
    state({ date: "2026-08-10", status: "Available", slots: [slot] }),
  ).toEqual({
    available: true,
    selected: true,
    withoutSlots: false,
    status: "disponível",
    blocked: false,
    partiallyBlocked: false,
  });
});

test.each(unavailableCases)(
  "desabilita status %s com o rótulo compartilhado",
  (status, slots, label, withoutSlots) => {
    expect(state({ date: "2026-08-10", status, slots })).toEqual({
      available: false,
      selected: false,
      withoutSlots,
      status: label,
      blocked: status === "Blocked",
      partiallyBlocked: false,
    });
  },
);

test("desabilita data ausente da disponibilidade", () => {
  expect(state(undefined)).toEqual({
    available: false,
    selected: false,
    withoutSlots: false,
    status: "indisponível",
    blocked: false,
    partiallyBlocked: false,
  });
});

test("data passada no fuso da clínica prevalece sobre o status da API", () => {
  expect(
    state(
      { date: "2026-08-09", status: "Available", slots: [slot] },
      "2026-08-10",
    ),
  ).toEqual({
    available: false,
    selected: false,
    withoutSlots: false,
    status: "data passada",
    blocked: false,
    partiallyBlocked: false,
  });
});

test("permite data passada sem disponibilidade somente para navegação histórica", () => {
  expect(
    getCalendarAvailabilityState({
      date: "2026-08-09",
      availability: undefined,
      clinicToday: "2026-08-10",
      selectedDate: "2026-08-09",
      alwaysSelectable: true,
    }),
  ).toEqual({
    available: true,
    selected: true,
    withoutSlots: false,
    status: "data passada",
    blocked: false,
    partiallyBlocked: false,
  });
});

test("na Agenda o dia sem horário livre abre quando tem o que mostrar e mantém a marca", () => {
  // Hoje depois do último horário livre chega como "Full": as consultas do dia seguem lá.
  expect(
    getCalendarAvailabilityState({
      date: "2026-08-10",
      availability: { date: "2026-08-10", status: "Full", slots: [] },
      clinicToday: "2026-08-10",
      selectedDate: null,
      alwaysSelectable: true,
    }),
  ).toMatchObject({ available: true, withoutSlots: true, status: "sem horários" });

  expect(
    getCalendarAvailabilityState({
      date: "2026-08-10",
      availability: { date: "2026-08-10", status: "NoSchedule", slots: [] },
      clinicToday: "2026-08-10",
      selectedDate: null,
      alwaysSelectable: true,
    }),
  ).toMatchObject({ available: true, status: "sem agenda" });
});

test("na Agenda o dia bloqueado abre e o bloqueio parcial é identificado", () => {
  const blockedDay = { date: "2026-08-10", status: "Blocked" as const, slots: [] };
  expect(
    getCalendarAvailabilityState({
      date: "2026-08-10",
      availability: blockedDay,
      clinicToday: "2026-08-10",
      selectedDate: "2026-08-10",
      blockedSelectable: true,
    }),
  ).toMatchObject({ available: true, selected: true, blocked: true, status: "bloqueado" });

  // Passado bloqueado continua como data passada: não há o que liberar.
  expect(
    getCalendarAvailabilityState({
      date: "2026-08-09",
      availability: { ...blockedDay, date: "2026-08-09" },
      clinicToday: "2026-08-10",
      selectedDate: null,
      blockedSelectable: true,
    }),
  ).toMatchObject({ available: false, blocked: false, status: "data passada" });

  expect(
    state({
      date: "2026-08-10",
      status: "Available",
      slots: [slot],
      blockedPeriods: [{ startLocal: "14:00:00", endLocal: "18:00:00" }],
    }),
  ).toMatchObject({ available: true, partiallyBlocked: true, blocked: false });
});

test("calcula hoje no fuso da clínica e tolera identificador inválido", () => {
  const instant = new Date("2026-08-11T01:00:00Z");
  expect(getDateOnlyInTimeZone("America/Sao_Paulo", instant)).toBe(
    "2026-08-10",
  );
  expect(getDateOnlyInTimeZone("Europe/Berlin", instant)).toBe("2026-08-11");
  expect(getDateOnlyInTimeZone("Fuso/Inexistente", instant)).toBeNull();
});
