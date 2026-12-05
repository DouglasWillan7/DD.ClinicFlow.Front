import { describe, expect, test } from "vitest";
import type { IndicatorMonth, IndicatorTotals } from "../../api/types";
import {
  averageTicket,
  buildIndicatorsPath,
  describeDelta,
  formatCompact,
  formatInteger,
  formatMoney,
  formatRange,
  formatShare,
  hasRevenueData,
  highlightedMonths,
  isPeriodPreset,
  monthLongLabel,
  monthShortLabel,
  niceScale,
  originRows,
  pricedCompleted,
  resolvePeriod,
} from "./indicators";

/** O Intl separa moeda e número com espaço não separável; os testes comparam com espaço comum. */
const plain = (text: string) => text.replace(/\u00a0/g, " ");

const totals: IndicatorTotals = {
  patientsAttended: 92,
  newPatients: 21,
  completed: 112,
  noShows: 7,
  cancelled: 9,
  inPerson: 84,
  teleconsultation: 28,
  privateCompleted: 50,
  planCompleted: 62,
  privateRevenue: 19000,
  planRevenue: 8655,
  unpricedCompleted: 4,
  averageDurationMinutes: 27,
  averageWaitMinutes: 9,
};

function yearOf(revenueByMonth: Record<string, number> = {}): IndicatorMonth[] {
  return Array.from({ length: 12 }, (_, index) => {
    const month = `2026-${String(index + 1).padStart(2, "0")}`;
    return {
      month,
      patientsAttended: 0,
      completed: 0,
      privateRevenue: revenueByMonth[month] ?? 0,
      planRevenue: 0,
    };
  });
}

describe("períodos prontos", () => {
  const today = "2026-12-04";

  test("mês passado é o mês fechado e compara com o mês anterior a ele", () => {
    expect(resolvePeriod("mes-passado", today)).toEqual({
      ok: true,
      range: { from: "2026-11-01", to: "2026-11-30" },
      compare: { from: "2026-10-01", to: "2026-10-31" },
      compareLabel: "vs. outubro",
    });
  });

  test("este mês vai até hoje e compara com os mesmos dias do mês anterior", () => {
    expect(resolvePeriod("mes", today)).toEqual({
      ok: true,
      range: { from: "2026-12-01", to: "2026-12-04" },
      compare: { from: "2026-11-01", to: "2026-11-04" },
      compareLabel: "vs. mesmo período de novembro",
    });
  });

  test("últimos 3 e 6 meses contam o mês corrente e comparam com a janela anterior", () => {
    expect(resolvePeriod("3m", today)).toMatchObject({
      range: { from: "2026-10-01", to: "2026-12-04" },
      compare: { from: "2026-07-01", to: "2026-09-04" },
      compareLabel: "vs. os 3 meses anteriores",
    });
    expect(resolvePeriod("6m", today)).toMatchObject({
      range: { from: "2026-07-01", to: "2026-12-04" },
      compare: { from: "2026-01-01", to: "2026-06-04" },
      compareLabel: "vs. os 6 meses anteriores",
    });
  });

  test("este ano compara com o mesmo trecho do ano anterior", () => {
    expect(resolvePeriod("ano", today)).toMatchObject({
      range: { from: "2026-01-01", to: "2026-12-04" },
      compare: { from: "2025-01-01", to: "2025-12-04" },
      compareLabel: "vs. mesmo período de 2025",
    });
  });

  test("dia que não existe no mês anterior cai no último dia dele", () => {
    expect(resolvePeriod("mes", "2026-03-31")).toMatchObject({
      range: { from: "2026-03-01", to: "2026-03-31" },
      compare: { from: "2026-02-01", to: "2026-02-28" },
    });
    // Janeiro olha para dezembro do ano anterior.
    expect(resolvePeriod("mes-passado", "2026-01-15")).toMatchObject({
      range: { from: "2025-12-01", to: "2025-12-31" },
      compare: { from: "2025-11-01", to: "2025-11-30" },
      compareLabel: "vs. novembro",
    });
  });
});

describe("período personalizado", () => {
  test("compara com a janela de mesmo tamanho logo antes", () => {
    expect(
      resolvePeriod("personalizado", "2026-12-04", { from: "2026-11-10", to: "2026-11-19" }),
    ).toEqual({
      ok: true,
      range: { from: "2026-11-10", to: "2026-11-19" },
      compare: { from: "2026-10-31", to: "2026-11-09" },
      compareLabel: "vs. os 10 dias anteriores",
    });
    expect(
      resolvePeriod("personalizado", "2026-12-04", { from: "2026-11-10", to: "2026-11-10" }),
    ).toMatchObject({
      compare: { from: "2026-11-09", to: "2026-11-09" },
      compareLabel: "vs. o dia anterior",
    });
  });

  test("recusa datas ausentes, inexistentes, invertidas ou acima de 366 dias", () => {
    expect(resolvePeriod("personalizado", "2026-12-04", { from: "2026-11-10", to: null })).toEqual({
      ok: false,
      message: "Informe as duas datas do período.",
    });
    expect(
      resolvePeriod("personalizado", "2026-12-04", { from: "2026-02-30", to: "2026-03-10" }),
    ).toMatchObject({ ok: false });
    expect(
      resolvePeriod("personalizado", "2026-12-04", { from: "2026-11-20", to: "2026-11-10" }),
    ).toEqual({ ok: false, message: "A data inicial deve ser anterior ou igual à final." });
    expect(
      resolvePeriod("personalizado", "2026-12-04", { from: "2025-01-01", to: "2026-01-02" }),
    ).toEqual({ ok: false, message: "O período pode ter no máximo 366 dias." });
    // 366 dias exatos ainda passam.
    expect(
      resolvePeriod("personalizado", "2026-12-04", { from: "2025-01-01", to: "2026-01-01" }),
    ).toMatchObject({ ok: true });
  });
});

test("só os valores conhecidos de período são aceitos da URL", () => {
  expect(isPeriodPreset("3m")).toBe(true);
  expect(isPeriodPreset("personalizado")).toBe(true);
  expect(isPeriodPreset("semana")).toBe(false);
  expect(isPeriodPreset(null)).toBe(false);
});

test("descreve o intervalo sem repetir mês e ano à toa", () => {
  expect(formatRange({ from: "2026-11-01", to: "2026-11-30" })).toBe("1 a 30 de novembro de 2026");
  expect(formatRange({ from: "2026-10-01", to: "2026-12-04" })).toBe(
    "1 de outubro a 4 de dezembro de 2026",
  );
  expect(formatRange({ from: "2025-12-01", to: "2026-01-04" })).toBe(
    "1 de dezembro de 2025 a 4 de janeiro de 2026",
  );
  expect(formatRange({ from: "2026-12-04", to: "2026-12-04" })).toBe("4 de dezembro de 2026");
});

test("monta o pedido com o período de comparação e só leva o médico quando há um", () => {
  const range = { from: "2026-11-01", to: "2026-11-30" };
  const compare = { from: "2026-10-01", to: "2026-10-31" };
  expect(buildIndicatorsPath(range, compare)).toBe(
    "/indicators?from=2026-11-01&to=2026-11-30&compareFrom=2026-10-01&compareTo=2026-10-31",
  );
  expect(buildIndicatorsPath(range, compare, "user-1")).toBe(
    "/indicators?from=2026-11-01&to=2026-11-30&compareFrom=2026-10-01&compareTo=2026-10-31&doctorId=user-1",
  );
});

test("rótulos de mês curtos e por extenso", () => {
  expect(monthShortLabel("2026-01")).toBe("jan");
  expect(monthShortLabel("2026-03")).toBe("mar");
  expect(monthLongLabel("2026-11")).toBe("novembro de 2026");
});

test("destaca os meses do período no gráfico do ano", () => {
  const months = yearOf();
  const highlighted = highlightedMonths(months, { from: "2026-10-01", to: "2026-12-04" });
  expect(highlighted.map((value, index) => (value ? months[index].month : null)).filter(Boolean)).toEqual([
    "2026-10",
    "2026-11",
    "2026-12",
  ]);
  // Período que começou no ano anterior destaca só os meses que o gráfico mostra.
  expect(
    highlightedMonths(months, { from: "2025-11-01", to: "2026-01-20" }).filter(Boolean),
  ).toHaveLength(1);
});

describe("escala do gráfico", () => {
  test("usa marcas redondas que cobrem o maior valor", () => {
    expect(niceScale(97, { integer: true })).toEqual({ step: 25, top: 100, ticks: [0, 25, 50, 75, 100] });
    expect(niceScale(29230)).toEqual({ step: 10000, top: 30000, ticks: [0, 10000, 20000, 30000] });
    expect(niceScale(100, { integer: true }).top).toBe(100);
  });

  test("contagens pequenas não ganham marcas fracionárias", () => {
    expect(niceScale(3, { integer: true })).toEqual({ step: 1, top: 3, ticks: [0, 1, 2, 3] });
    expect(niceScale(6, { integer: true }).ticks.every(Number.isInteger)).toBe(true);
  });

  test("gráfico vazio tem um eixo mínimo", () => {
    expect(niceScale(0)).toEqual({ step: 1, top: 1, ticks: [0, 1] });
    expect(niceScale(0, { integer: true })).toEqual({ step: 1, top: 1, ticks: [0, 1] });
  });
});

test("formata números, reais e partes do total em pt-BR", () => {
  expect(formatInteger(1284)).toBe("1.284");
  expect(plain(formatMoney(27655))).toBe("R$ 27.655");
  expect(plain(formatMoney(246.9))).toBe("R$ 247");
  expect(plain(formatCompact(27655))).toBe("27,7 mil");
  expect(formatCompact(0)).toBe("0");
  expect(formatShare(19000, 27655)).toBe("69%");
  expect(formatShare(5, 0)).toBe("0%");
});

test("variação diz direção e tamanho", () => {
  expect(describeDelta(92, 97)).toEqual({ direction: "down", amount: 5 });
  expect(describeDelta(112, 100)).toEqual({ direction: "up", amount: 12 });
  expect(describeDelta(7, 7)).toEqual({ direction: "same", amount: 0 });
});

test("valor médio considera só as consultas com valor", () => {
  expect(pricedCompleted(totals)).toBe(108);
  expect(averageTicket(totals)).toBeCloseTo(27655 / 108);
  expect(averageTicket({ ...totals, unpricedCompleted: 112 })).toBeNull();
});

test("faturamento só é considerado vazio sem nenhum valor no período nem no ano", () => {
  const unpriced = { ...totals, privateRevenue: 0, planRevenue: 0, unpricedCompleted: 112 };
  expect(hasRevenueData(unpriced, yearOf())).toBe(false);
  expect(hasRevenueData(unpriced, yearOf({ "2026-03": 380 }))).toBe(true);
  expect(hasRevenueData(totals, yearOf())).toBe(true);
  // Consulta com valor zero (cortesia) conta como valor registrado.
  expect(hasRevenueData({ ...unpriced, unpricedCompleted: 100 }, yearOf())).toBe(true);
});

test("origens: particular primeiro, convênios do maior para o menor, nome pelo catálogo", () => {
  const rows = originRows(
    [
      { healthcarePlanId: "plan-b", completed: 12, revenue: 1440 },
      { healthcarePlanId: null, completed: 50, revenue: 19000 },
      { healthcarePlanId: "plan-a", completed: 31, revenue: 4650 },
      { healthcarePlanId: "plan-x", completed: 1, revenue: 0 },
    ],
    [
      { id: "plan-a", name: "Amil" },
      { id: "plan-b", name: "Bradesco Saúde" },
    ],
  );
  expect(rows.map((row) => row.name)).toEqual([
    "Particular",
    "Amil",
    "Bradesco Saúde",
    "Convênio fora do catálogo",
  ]);
  expect(rows[0]).toEqual({ key: "particular", name: "Particular", completed: 50, revenue: 19000 });
});
