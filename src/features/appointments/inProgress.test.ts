import { expect, test } from "vitest";
import type { Appointment } from "../../api/types";
import {
  agendaPathFor,
  formatElapsedAgo,
  formatElapsedClock,
  formatOpenSince,
  isForgotten,
} from "./inProgress";

const timeZone = "America/Sao_Paulo";
const now = new Date("2026-12-02T18:00:00Z").getTime(); // 15:00 em São Paulo

function open(actualStartUtc: string, startUtc = actualStartUtc): Appointment {
  return {
    id: "a-1",
    patientId: "p-1",
    patientName: "Marina Lopes",
    doctorUserId: "d-1",
    startUtc,
    endUtc: startUtc,
    type: "InPerson",
    status: "InProgress",
    notes: null,
    createdAtUtc: startUtc,
    actualStartUtc,
  };
}

test("o relógio mostra as horas só depois de uma hora", () => {
  expect(formatElapsedClock(0)).toBe("00:00");
  expect(formatElapsedClock(12 * 60_000 + 34_000)).toBe("12:34");
  expect(formatElapsedClock(3_600_000 + 5 * 60_000 + 9_000)).toBe("1:05:09");
});

test("o tempo aproximado vai de agora mesmo a horas e minutos", () => {
  expect(formatElapsedAgo(40_000)).toBe("agora mesmo");
  expect(formatElapsedAgo(12 * 60_000)).toBe("há 12 min");
  expect(formatElapsedAgo(125 * 60_000)).toBe("há 2 h 05 min");
});

test("atendimento aberto há mais de três horas é tratado como esquecido", () => {
  expect(isForgotten(open("2026-12-02T15:00:00Z"), now)).toBe(false);
  expect(isForgotten(open("2026-12-02T14:59:00Z"), now)).toBe(true);
});

test("a abertura é dita no fuso da clínica, com o dia quando não foi hoje", () => {
  expect(formatOpenSince(open("2026-12-02T13:40:00Z"), now, timeZone)).toBe("10:40");
  expect(formatOpenSince(open("2026-12-01T19:40:00Z"), now, timeZone)).toBe("ontem, 16:40");
  expect(formatOpenSince(open("2026-11-28T19:40:00Z"), now, timeZone)).toBe("28/11, 16:40");
  // 01:30 UTC do dia 2 ainda é a noite do dia 1 em São Paulo.
  expect(formatOpenSince(open("2026-12-02T01:30:00Z"), now, timeZone)).toBe("ontem, 22:30");
});

test("a agenda abre no dia marcado da consulta quando ele não é hoje", () => {
  expect(agendaPathFor(open("2026-12-02T13:40:00Z"), now, timeZone)).toBe("/app/agenda?doctorId=d-1");
  expect(agendaPathFor(open("2026-12-01T19:40:00Z"), now, timeZone)).toBe("/app/agenda?doctorId=d-1&date=2026-12-01");
});
