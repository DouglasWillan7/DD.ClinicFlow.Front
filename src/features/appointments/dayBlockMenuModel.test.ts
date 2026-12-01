import type {
  Appointment,
  DoctorScheduleBlock,
  DoctorScheduleInterval,
} from "../../api/types";
import { buildDayBlockMenu } from "./dayBlockMenuModel";

// 2099-08-10 é segunda-feira.
const monday = "2099-08-10";
const timeZone = "America/Sao_Paulo";
const intervals: DoctorScheduleInterval[] = [
  { id: "m", dayOfWeek: "Monday", startLocal: "08:00:00", endLocal: "12:00:00" },
  { id: "t", dayOfWeek: "Monday", startLocal: "14:00:00", endLocal: "18:00:00" },
];

function block(overrides: Partial<DoctorScheduleBlock>): DoctorScheduleBlock {
  return { id: "b", date: monday, startLocal: null, endLocal: null, reason: null, ...overrides };
}

function appointment(startUtc: string, endUtc: string): Appointment {
  return {
    id: startUtc,
    patientId: "p",
    patientName: "Marina Oliveira",
    doctorUserId: "d",
    startUtc,
    endUtc,
    type: "InPerson",
    status: "Confirmed",
    notes: null,
    createdAtUtc: "2099-08-01T12:00:00Z",
  };
}

test("dia livre oferece dia inteiro, manhã e tarde, com as consultas que ficariam dentro", () => {
  const menu = buildDayBlockMenu({
    date: monday,
    intervals,
    blocks: [],
    // 09:00 na segunda e 15:00 na terça: só a de segunda conta.
    appointments: [
      appointment("2099-08-10T12:00:00Z", "2099-08-10T12:30:00Z"),
      appointment("2099-08-11T18:00:00Z", "2099-08-11T18:30:00Z"),
    ],
    timeZone,
  });

  expect(menu.removals).toEqual([]);
  expect(menu.options.map(({ label, hint, affectedAppointments }) => [label, hint, affectedAppointments])).toEqual([
    ["Bloquear dia inteiro", "Todos os horários", 1],
    ["Bloquear manhã", "08:00–12:00", 1],
    ["Bloquear tarde", "14:00–18:00", 0],
  ]);
});

test("dia bloqueado oferece só liberar, com o motivo", () => {
  const menu = buildDayBlockMenu({
    date: monday,
    intervals,
    blocks: [block({ id: "ferias", reason: "Férias" })],
    appointments: [],
    timeZone,
  });

  expect(menu.removals.map(({ label, hint }) => [label, hint])).toEqual([
    ["Remover bloqueio do dia", "Férias"],
  ]);
  expect(menu.options).toEqual([]);
});

test("período bloqueado aparece para liberar e o turno livre continua bloqueável", () => {
  const menu = buildDayBlockMenu({
    date: monday,
    intervals,
    blocks: [
      block({ id: "tarde", startLocal: "14:00:00", endLocal: "18:00:00" }),
      block({ id: "outro-dia", date: "2099-08-11" }),
    ],
    appointments: [],
    timeZone,
  });

  expect(menu.removals.map(({ label, hint }) => [label, hint])).toEqual([
    ["Remover bloqueio 14:00–18:00", "Sem motivo informado"],
  ]);
  expect(menu.options.map((option) => option.value)).toEqual(["morning"]);
});

test("dia sem grade não oferece bloqueio", () => {
  const menu = buildDayBlockMenu({
    date: "2099-08-16",
    intervals,
    blocks: [],
    appointments: [],
    timeZone,
  });

  expect(menu).toEqual({ removals: [], runRemoval: null, options: [], canBlockRange: false });
});

test("dia com grade e sem dia inteiro bloqueado pode começar um bloqueio de vários dias", () => {
  const free = buildDayBlockMenu({ date: monday, intervals, blocks: [], appointments: [], timeZone });
  const afternoonBlocked = buildDayBlockMenu({
    date: monday,
    intervals,
    blocks: [block({ id: "tarde", startLocal: "14:00:00", endLocal: "18:00:00" })],
    appointments: [],
    timeZone,
  });
  const blocked = buildDayBlockMenu({
    date: monday,
    intervals,
    blocks: [block({ id: "ferias" })],
    appointments: [],
    timeZone,
  });

  expect(free.canBlockRange).toBe(true);
  expect(afternoonBlocked.canBlockRange).toBe(true);
  expect(blocked.canBlockRange).toBe(false);
});

test("dia que faz parte de um período oferece liberar o dia e o período inteiro", () => {
  const menu = buildDayBlockMenu({
    date: "2099-08-11",
    intervals,
    blocks: [
      block({ id: "f1", date: monday, reason: "Férias" }),
      block({ id: "f2", date: "2099-08-11", reason: "Férias" }),
      block({ id: "f3", date: "2099-08-12", reason: "Férias" }),
      // Motivo diferente: não emenda no período.
      block({ id: "c1", date: "2099-08-13", reason: "Congresso" }),
    ],
    appointments: [],
    timeZone,
  });

  expect(menu.removals.map(({ label, hint }) => [label, hint])).toEqual([
    ["Remover bloqueio do dia", "Férias"],
  ]);
  expect(menu.runRemoval?.label).toBe("Remover bloqueio de 10/08 a 12/08");
  expect(menu.runRemoval?.hint).toBe("3 dias · Férias");
  expect(menu.runRemoval?.run.blocks.map((item) => item.id)).toEqual(["f1", "f2", "f3"]);
});

test("dia inteiro isolado não oferece liberar período", () => {
  const menu = buildDayBlockMenu({
    date: monday,
    intervals,
    blocks: [block({ id: "folga" }), block({ id: "outro", date: "2099-08-12" })],
    appointments: [],
    timeZone,
  });

  expect(menu.runRemoval).toBeNull();
});
