import type { DoctorScheduleBlock } from "../../api/types";
import { summarizeUpcomingBlocks } from "./upcomingBlocksModel";

function block(id: string, date: string, overrides: Partial<DoctorScheduleBlock> = {}): DoctorScheduleBlock {
  return { id, date, startLocal: null, endLocal: null, reason: null, ...overrides };
}

test("agrupa dias inteiros seguidos com o mesmo motivo e mantém o resto separado", () => {
  const chips = summarizeUpcomingBlocks(
    [
      block("f3", "2099-12-17", { reason: "Férias" }),
      block("f1", "2099-12-15", { reason: "Férias" }),
      block("f2", "2099-12-16", { reason: "Férias" }),
      // Buraco de um dia: novo grupo.
      block("f5", "2099-12-19", { reason: "Férias" }),
      // Motivo diferente no dia seguinte: não emenda.
      block("c1", "2099-12-20", { reason: "Congresso" }),
      block("t1", "2099-12-01", { startLocal: "14:00:00", endLocal: "18:00:00" }),
      // Passado fica de fora.
      block("old", "2099-11-01", { reason: "Férias" }),
    ],
    "2099-11-30",
  );

  expect(chips.map(({ label, date, description }) => [label, date, description])).toEqual([
    ["01/12 · 14:00–18:00", "2099-12-01", "01/12, 14:00–18:00"],
    ["15/12–17/12 · Dia inteiro", "2099-12-15", "De 15/12 a 17/12, dia inteiro, Férias"],
    ["19/12 · Dia inteiro", "2099-12-19", "19/12, dia inteiro, Férias"],
    ["20/12 · Dia inteiro", "2099-12-20", "20/12, dia inteiro, Congresso"],
  ]);
});

test("períodos do mesmo dia viram chips separados, em ordem de horário", () => {
  const chips = summarizeUpcomingBlocks(
    [
      block("t", "2099-12-01", { startLocal: "14:00:00", endLocal: "18:00:00" }),
      block("m", "2099-12-01", { startLocal: "08:00:00", endLocal: "10:00:00" }),
    ],
    "2099-11-30",
  );

  expect(chips.map((chip) => chip.label)).toEqual(["01/12 · 08:00–10:00", "01/12 · 14:00–18:00"]);
});
