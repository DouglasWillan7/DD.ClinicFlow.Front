import { expect, test } from "vitest";
import type { DoctorScheduleInterval, ScheduleDay } from "../../api/types";
import { summarizeWeek } from "./weekSummary";

function interval(dayOfWeek: ScheduleDay, startLocal: string, endLocal: string): DoctorScheduleInterval {
  return { id: `${dayOfWeek}-${startLocal}`, dayOfWeek, startLocal, endLocal };
}

test("dias seguidos com os mesmos horários viram uma linha só", () => {
  const week: ScheduleDay[] = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
  const rows = summarizeWeek({
    intervals: [
      // Fora de ordem de propósito: a linha sai na ordem do relógio.
      ...week.map((day) => interval(day, "14:00:00", "18:00:00")),
      ...week.map((day) => interval(day, "08:00:00", "12:00:00")),
      interval("Saturday", "08:00:00", "12:00:00"),
    ],
  });

  expect(rows).toEqual([
    { label: "Segunda a sexta", hours: "08:00–12:00 · 14:00–18:00" },
    { label: "Sábado", hours: "08:00–12:00" },
  ]);
});

test("um dia sem atendimento no meio quebra a sequência", () => {
  const rows = summarizeWeek({
    intervals: [
      interval("Monday", "08:00:00", "12:00:00"),
      interval("Tuesday", "08:00:00", "12:00:00"),
      interval("Thursday", "08:00:00", "12:00:00"),
    ],
  });

  expect(rows).toEqual([
    { label: "Segunda a terça", hours: "08:00–12:00" },
    { label: "Quinta-feira", hours: "08:00–12:00" },
  ]);
});

test("semana sem horários não gera linhas", () => {
  expect(summarizeWeek({ intervals: [] })).toEqual([]);
});
