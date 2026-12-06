import { describe, expect, it } from "vitest";
import {
  buildMetrics,
  buildRows,
  buildSeries,
  deltaTone,
  describeDelta,
  formatMetricValue,
  formatMetricWithUnit,
  formatPeriod,
  formatShortMonth,
  formatSignedDelta,
} from "./assessmentMetrics";
import { columnParameters } from "./assessmentParameters";
import { assessment, catalog, customParameter, defaultSet } from "./assessmentTestData";

const metrics = buildMetrics(columnParameters(defaultSet()));
const metricById = Object.fromEntries(metrics.map((metric) => [metric.id, metric]));

describe("colunas a partir da lista do médico", () => {
  it("quem não personalizou vê as oito colunas de sempre, sem a altura", () => {
    expect(metrics.map((m) => m.label)).toEqual([
      "Peso",
      "IMC",
      "Gordura",
      "Braço",
      "Antebraço",
      "Cintura",
      "Coxa",
      "Panturrilha",
    ]);
  });

  it("os padrões mantêm as cores do desenho original", () => {
    expect(metricById.Peso.color).toBe("#3b5bfe");
    expect(metricById.Imc.color).toBe("#e8404a");
    expect(metricById.Panturrilha.color).toBe("#64748b");
  });

  it("lê o IMC do campo derivado pelo backend, não de uma medida", () => {
    const withBmi = assessment("2026-01-21", [["Peso", 84.1]], 26.5);

    expect(metricById.Imc.read(withBmi)).toBe(26.5);
    expect(metricById.Imc.read(assessment("2026-01-21", [["Peso", 84.1]]))).toBeNull();
  });

  it("segue a ordem, a unidade e as casas da lista recebida", () => {
    const custom = customParameter("c1", "Escore de fadiga", "pts", { decimals: 2 });
    const own = buildMetrics([catalog.PressaoSistolica, custom, catalog.Peso]);

    expect(own.map((m) => [m.label, m.unit, m.decimals, m.favorable])).toEqual([
      ["PA sistólica", "mmHg", 0, 0],
      ["Escore de fadiga", "pts", 2, 0],
      ["Peso", "kg", 1, -1],
    ]);
    expect(own[1].read(assessment("2026-01-21", [["c1", 31.25]]))).toBe(31.25);
    // Parâmetro criado ganha uma cor da paleta, estável para o mesmo id.
    expect(own[1].color).toBe(buildMetrics([custom])[0].color);
    expect(own[1].color).toMatch(/^#[0-9a-f]{6}$/);
    // Com as cores da lista inteira, tirar colunas da tabela não repinta as que ficam.
    const colors = new Map([["c1", "#0369a1"], ["Peso", "#3b5bfe"]]);
    expect(buildMetrics([custom], colors)[0].color).toBe("#0369a1");
  });
});

describe("deltaTone", () => {
  it("inverte o sinal favorável conforme a métrica", () => {
    expect(deltaTone(metricById.Peso, -0.8)).toBe("good");
    expect(deltaTone(metricById.Peso, 0.8)).toBe("bad");
    expect(deltaTone(metricById.Braco, 0.1)).toBe("good");
    expect(deltaTone(metricById.Braco, -0.1)).toBe("bad");
    expect(deltaTone(metricById.Cintura, 0)).toBe("flat");
  });

  it("sem variação favorável definida, a diferença não vira boa nem má notícia", () => {
    const [pressure] = buildMetrics([catalog.PressaoSistolica]);

    expect(deltaTone(pressure, 12)).toBe("neutral");
    expect(deltaTone(pressure, -12)).toBe("neutral");
    expect(deltaTone(pressure, 0)).toBe("flat");
    expect(describeDelta("neutral")).toBe("sem indicação de melhora ou piora");
  });
});

describe("buildRows", () => {
  const list = [
    assessment("2026-01-21", [["Peso", 84.1]], 26.5),
    assessment("2025-11-12", [["Peso", 84.9]], 26.7),
    assessment("2025-09-03", [["Peso", 85.8]], 27),
  ];

  it("ordena da mais recente para a mais antiga e numera do início do histórico", () => {
    const rows = buildRows(list, metrics);

    expect(rows.map((row) => row.assessment.assessedOn)).toEqual([
      "2026-01-21",
      "2025-11-12",
      "2025-09-03",
    ]);
    expect(rows.map((row) => row.number)).toEqual([3, 2, 1]);
  });

  it("calcula a variação contra a avaliação anterior", () => {
    const rows = buildRows(list, metrics);

    expect(rows[0].cells.Peso.delta).toBe(-0.8);
    expect(rows[1].cells.Peso.delta).toBe(-0.9);
    expect(rows[2].cells.Peso.delta).toBeNull();
  });

  it("compara com a última avaliação que mediu a métrica, pulando as lacunas", () => {
    const rows = buildRows(
      [
        assessment("2026-01-21", [["Cintura", 84]]),
        assessment("2025-11-12", [["Peso", 84.9]]),
        assessment("2025-09-03", [["Cintura", 86]]),
      ],
      metrics,
    );

    expect(rows[0].cells.Cintura.delta).toBe(-2);
    expect(rows[1].cells.Cintura.value).toBeNull();
    expect(rows[1].cells.Cintura.delta).toBeNull();
  });

  it("não inventa variação na primeira medição de cada métrica", () => {
    const rows = buildRows(
      [
        assessment("2026-01-21", [
          ["Peso", 84.1],
          ["Coxa", 56],
        ]),
        assessment("2025-11-12", [["Peso", 84.9]]),
      ],
      metrics,
    );

    expect(rows[0].cells.Peso.delta).toBe(-0.8);
    expect(rows[0].cells.Coxa.delta).toBeNull();
  });
});

describe("variação com as casas do parâmetro", () => {
  it("parâmetro inteiro e de duas casas não herdam o arredondamento de uma casa", () => {
    const own = buildMetrics([catalog.PressaoSistolica, catalog.Das28]);
    const rows = buildRows(
      [
        assessment("2026-01-21", [["PressaoSistolica", 128], ["Das28", 3.21]]),
        assessment("2025-11-12", [["PressaoSistolica", 140], ["Das28", 3.46]]),
      ],
      own,
    );

    expect(rows[0].cells.PressaoSistolica.delta).toBe(-12);
    expect(rows[0].cells.Das28.delta).toBe(-0.25);
  });
});

describe("buildSeries", () => {
  it("guarda o índice cronológico de cada amostra, ignorando as lacunas", () => {
    const series = buildSeries(
      [
        assessment("2025-09-03", [["Peso", 85.8]]),
        assessment("2025-11-12", []),
        assessment("2026-01-21", [["Peso", 84.1]]),
      ],
      metrics,
    );
    const peso = series.find((item) => item.metric.id === "Peso")!;

    expect(peso.samples.map((sample) => sample.index)).toEqual([0, 2]);
    expect(peso.min).toBe(84.1);
    expect(peso.max).toBe(85.8);
    expect(peso.latest?.value).toBe(84.1);
    expect(peso.delta).toBe(-1.7);
  });

  it("métrica sem nenhuma medição fica vazia em vez de sumir", () => {
    const series = buildSeries([assessment("2026-01-21", [["Peso", 84.1]])], metrics);
    const coxa = series.find((item) => item.metric.id === "Coxa")!;

    expect(coxa.samples).toEqual([]);
    expect(coxa.latest).toBeNull();
    expect(coxa.delta).toBeNull();
  });
});

describe("formatação", () => {
  it("mostra sempre uma casa decimal, com vírgula", () => {
    expect(formatMetricValue(84)).toBe("84,0");
    expect(formatMetricValue(26.53)).toBe("26,5");
    expect(formatMetricValue(null)).toBe("—");
  });

  it("usa as casas do parâmetro quando ele não é de uma casa", () => {
    expect(formatMetricValue(120, 0)).toBe("120");
    expect(formatMetricValue(3.2, 2)).toBe("3,20");
    expect(formatSignedDelta(-12, 0)).toBe("−12");
    expect(formatSignedDelta(0, 0)).toBe("0");
    expect(formatSignedDelta(0.25, 2)).toBe("+0,25");
  });

  it("junta valor e unidade, e sem valor mostra só o traço", () => {
    const [pressure] = buildMetrics([catalog.PressaoSistolica]);

    expect(formatMetricWithUnit(128, pressure)).toBe("128 mmHg");
    expect(formatMetricWithUnit(null, pressure)).toBe("—");
  });

  it("assina a variação com o menos tipográfico", () => {
    expect(formatSignedDelta(0.1)).toBe("+0,1");
    expect(formatSignedDelta(-0.8)).toBe("−0,8");
    expect(formatSignedDelta(0)).toBe("0,0");
  });

  it("resume o período em mês e ano curtos", () => {
    expect(formatShortMonth("2025-02-10")).toBe("fev 25");
    expect(
      formatPeriod([
        assessment("2026-07-28", []),
        assessment("2025-02-10", []),
      ]),
    ).toBe("fev 25 – jul 26");
  });

  it("período de uma avaliação só não vira intervalo", () => {
    expect(formatPeriod([assessment("2026-07-28", [])])).toBe("jul 26");
    expect(formatPeriod([])).toBeNull();
  });
});
