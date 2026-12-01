import type { DoctorScheduleBlock } from "../../api/types";
import { findBlockRun, formatRunDates, summarizeUpcomingBlocks } from "./upcomingBlocksModel";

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

test("cada chip leva o motivo e os bloqueios que resume, em ordem de data", () => {
  const chips = summarizeUpcomingBlocks(
    [
      block("f2", "2099-12-16", { reason: "Férias" }),
      block("f1", "2099-12-15", { reason: "Férias" }),
      block("t1", "2099-12-01", { startLocal: "14:00:00", endLocal: "18:00:00" }),
    ],
    "2099-11-30",
  );

  expect(chips.map(({ reason, blocks }) => [reason, blocks.map((item) => item.id)])).toEqual([
    [null, ["t1"]],
    ["Férias", ["f1", "f2"]],
  ]);
});

describe("findBlockRun", () => {
  const blocks = [
    block("f1", "2099-12-15", { reason: "Férias" }),
    block("f2", "2099-12-16", { reason: "Férias" }),
    block("f3", "2099-12-17", { reason: "Férias" }),
    // Buraco de um dia e motivo diferente: outros períodos.
    block("f5", "2099-12-19", { reason: "Férias" }),
    block("c1", "2099-12-20", { reason: "Congresso" }),
    block("t1", "2099-12-18", { startLocal: "14:00:00", endLocal: "18:00:00", reason: "Férias" }),
  ];

  test("junta os dias inteiros vizinhos com o mesmo motivo, a partir de qualquer um deles", () => {
    for (const start of [blocks[0], blocks[1], blocks[2]]) {
      const run = findBlockRun(blocks, start);
      expect(run.blocks.map((item) => item.id)).toEqual(["f1", "f2", "f3"]);
      expect(formatRunDates(run)).toBe("15/12–17/12");
    }
  });

  test("buraco, motivo diferente e bloqueio de horário não emendam", () => {
    expect(findBlockRun(blocks, blocks[3]).blocks.map((item) => item.id)).toEqual(["f5"]);
    expect(findBlockRun(blocks, blocks[4]).blocks.map((item) => item.id)).toEqual(["c1"]);
    expect(findBlockRun(blocks, blocks[5]).blocks.map((item) => item.id)).toEqual(["t1"]);
  });

  test("dias sem motivo seguidos também formam um período", () => {
    const unnamed = [block("a", "2099-12-01"), block("b", "2099-12-02")];

    expect(findBlockRun(unnamed, unnamed[1]).blocks.map((item) => item.id)).toEqual(["a", "b"]);
  });
});
