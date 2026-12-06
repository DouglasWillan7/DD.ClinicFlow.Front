import { describe, expect, test } from "vitest";
import {
  buildChartSeries,
  collectionDates,
  comparisonColors,
  defaultChartSelection,
  filterComparisonSeries,
  formatComparisonDelta,
  normalizePatientExamComparison,
  pointsOn,
  seriesDetail,
} from "./examComparison";
import { comparisonPayload, julyExamId, urineExamId } from "./examComparisonTestData";

const { series } = normalizePatientExamComparison(comparisonPayload());
const names = (list: typeof series) => list.map((item) => `${item.name}${item.subtitle ? ` (${item.subtitle})` : ""}`);

describe("normalização", () => {
  test("resposta sem séries vira lista vazia e estado desconhecido vira sem classificação", () => {
    expect(normalizePatientExamComparison({})).toEqual({ series: [] });
    const [only] = normalizePatientExamComparison({
      series: [{
        ...comparisonPayload().series![0],
        points: [{ examId: "e", date: "2026-01-01", numericValue: 1, valueText: "1", referenceState: "Whatever", deltaPercent: null }],
      }],
    }).series;
    expect(only.points[0].referenceState).toBe("indeterminado");
  });
});

describe("filtros", () => {
  test("busca ignora acento e caixa e alcança o material", () => {
    expect(names(filterComparisonSeries(series, { search: "VITAMINA", scope: "all" }))).toEqual(["Vitamina D"]);
    expect(names(filterComparisonSeries(series, { search: "urina", scope: "all" }))).toEqual(["Creatinina (Urina)"]);
  });

  test("fora da referência olha o resultado mais recente; limítrofe não conta", () => {
    expect(names(filterComparisonSeries(series, { search: "", scope: "altered" }))).toEqual(["Vitamina D"]);
  });

  test("com mais de uma coleta exclui a série de um ponto só", () => {
    expect(names(filterComparisonSeries(series, { search: "", scope: "repeated" })))
      .toEqual(["Glicose em jejum", "Vitamina D", "Creatinina (Urina)"]);
  });

  test("recorte por laudo mostra só as séries com resultado nele", () => {
    expect(names(filterComparisonSeries(series, { search: "", scope: "all", examId: julyExamId })))
      .toEqual(["Glicose em jejum"]);
    expect(names(filterComparisonSeries(series, { search: "", scope: "all", examId: urineExamId })))
      .toEqual(["Creatinina (Urina)"]);
  });
});

describe("coletas", () => {
  test("as datas saem uma vez cada, da mais antiga para a mais recente", () => {
    expect(collectionDates(series)).toEqual(["2026-03-10", "2026-07-14", "2026-11-24"]);
    expect(collectionDates([series[2]])).toEqual(["2026-11-24"]);
  });

  test("uma coleta sem medição não devolve ponto", () => {
    expect(pointsOn(series[1], "2026-07-14")).toEqual([]);
    expect(pointsOn(series[1], "2026-11-24").map((point) => point.valueText)).toEqual(["27"]);
  });
});

describe("apresentação", () => {
  test("variação com uma casa, sinal tipográfico e sem zero com sinal", () => {
    expect(formatComparisonDelta(-11.86)).toBe("−11,9%");
    expect(formatComparisonDelta(50)).toBe("+50%");
    expect(formatComparisonDelta(0.04)).toBe("0%");
    expect(formatComparisonDelta(null)).toBeNull();
  });

  test("o detalhe junta material e unidade", () => {
    expect(seriesDetail(series[2])).toBe("Soro · mg/dL");
    expect(seriesDetail(series[0])).toBe("mg/dL");
    expect(seriesDetail({ ...series[0], unit: null })).toBeNull();
  });

  test("cada série tem uma cor estável, que não depende do filtro", () => {
    const colors = comparisonColors(series);
    expect(new Set(colors.values()).size).toBe(series.length);
    expect(comparisonColors([...series].reverse())).toEqual(colors);
  });
});

describe("gráfico", () => {
  test("só entram séries com dois valores numéricos, na posição da coleta", () => {
    const dates = collectionDates(series);
    const chart = buildChartSeries(series, dates, comparisonColors(series));

    expect(chart.map((item) => item.series.name)).toEqual(["Glicose em jejum", "Vitamina D"]);
    expect(chart[1].samples.map((sample) => sample.index)).toEqual([0, 2]);
    expect([chart[0].min, chart[0].max, chart[0].latest.value]).toEqual([96, 118, 96]);
  });

  test("abre com as séries que já saíram da referência, até o limite", () => {
    expect(defaultChartSelection(series)).toEqual([series[0].key, series[1].key]);
    expect(defaultChartSelection(series, 1)).toEqual([series[0].key]);
    const allNormal = series.slice(0, 2).map((item) => ({
      ...item,
      points: item.points.map((point) => ({ ...point, referenceState: "normal" as const })),
    }));
    expect(defaultChartSelection(allNormal)).toEqual(allNormal.map((item) => item.key));
  });
});
