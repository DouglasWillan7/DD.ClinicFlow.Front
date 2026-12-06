import type { AssessmentParameter, BodyAssessment } from "../../api/types";
import { isCalculated, parameterColors } from "./assessmentParameters";
import { measurementValue, sortByDateAsc } from "./bodyAssessments";

/** Uma coluna da tabela e uma série do gráfico: um parâmetro da lista do médico. */
export interface AssessmentMetric {
  /** Id do parâmetro. */
  id: string;
  label: string;
  unit: string;
  decimals: number;
  /** 1 = subir é evolução favorável; -1 = descer é favorável; 0 = a variação não ganha cor. */
  favorable: 1 | -1 | 0;
  /** Cor da série no gráfico. Nunca é a única pista: a variação leva ícone e texto. */
  color: string;
  read(assessment: BodyAssessment): number | null;
}

const favorableSign = { Increase: 1, Decrease: -1, None: 0 } as const;

/**
 * As colunas saem da lista de parâmetros do médico, na ordem dela. Quem chama já tirou a
 * altura: ela é insumo do IMC, praticamente constante, e viraria uma coluna morta na tabela.
 */
export function buildMetrics(
  parameters: AssessmentParameter[],
  /** Cores calculadas sobre a lista inteira do médico, para tabela, gráfico e diálogo
   * concordarem e a cor de um parâmetro não mudar quando outro sai da tabela. */
  colors: ReadonlyMap<string, string> = parameterColors(parameters),
): AssessmentMetric[] {
  return parameters.map((parameter) => ({
    id: parameter.id,
    label: parameter.name,
    unit: parameter.unit,
    decimals: parameter.decimals,
    favorable: favorableSign[parameter.favorable],
    color: colors.get(parameter.id) ?? "#64748b",
    // O IMC é derivado no backend a partir de peso e altura, nunca digitado.
    read: isCalculated(parameter)
      ? (assessment) => assessment.bmi
      : (assessment) => measurementValue(assessment, parameter.id),
  }));
}

export type DeltaTone = "good" | "bad" | "flat" | "neutral";

export function deltaTone(metric: AssessmentMetric, delta: number): DeltaTone {
  if (delta === 0) return "flat";
  if (metric.favorable === 0) return "neutral";
  return delta * metric.favorable > 0 ? "good" : "bad";
}

const formatters = new Map<number, Intl.NumberFormat>();

function formatterFor(decimals: number) {
  let formatter = formatters.get(decimals);
  if (!formatter) {
    formatter = new Intl.NumberFormat("pt-BR", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    formatters.set(decimals, formatter);
  }
  return formatter;
}

/** Sempre com as casas do parâmetro, para as colunas alinharem com `tabular-nums`. */
export function formatMetricValue(value: number | null, decimals = 1) {
  return value === null ? "—" : formatterFor(decimals).format(value);
}

/** "84,1 kg"; sem valor, só o traço — "— kg" leria como uma medida. */
export function formatMetricWithUnit(value: number | null, metric: AssessmentMetric) {
  if (value === null) return "—";
  const text = formatMetricValue(value, metric.decimals);
  return metric.unit ? `${text} ${metric.unit}` : text;
}

export function formatSignedDelta(delta: number, decimals = 1) {
  if (delta === 0) return formatterFor(decimals).format(0);
  return `${delta > 0 ? "+" : "−"}${formatterFor(decimals).format(Math.abs(delta))}`;
}

const deltaDescriptions: Record<DeltaTone, string> = {
  good: "evolução favorável",
  bad: "evolução desfavorável",
  flat: "sem variação",
  neutral: "sem indicação de melhora ou piora",
};

export function describeDelta(tone: DeltaTone) {
  return deltaDescriptions[tone];
}

export interface MetricCell {
  value: number | null;
  /** Diferença para a avaliação anterior que registrou a mesma métrica. */
  delta: number | null;
}

export interface AssessmentRow {
  assessment: BodyAssessment;
  /** Posição na ordem cronológica: 1 é a avaliação mais antiga. */
  number: number;
  cells: Record<string, MetricCell>;
}

function roundTo(value: number, decimals: number) {
  return Number(value.toFixed(decimals));
}

/**
 * Linhas da tabela, da mais recente para a mais antiga. A variação compara com a
 * avaliação anterior **que mediu aquela métrica** — pular uma coleta não inventa
 * nem apaga a evolução.
 */
export function buildRows(
  assessments: BodyAssessment[],
  metrics: AssessmentMetric[],
): AssessmentRow[] {
  const chronological = sortByDateAsc(assessments);
  const previousValue = new Map<string, number>();

  const rows = chronological.map((assessment, index) => {
    const cells: Record<string, MetricCell> = {};

    for (const metric of metrics) {
      const value = metric.read(assessment);
      const previous = previousValue.get(metric.id);
      cells[metric.id] = {
        value,
        delta:
          value === null || previous === undefined
            ? null
            : roundTo(value - previous, metric.decimals),
      };
      if (value !== null) previousValue.set(metric.id, value);
    }

    return { assessment, number: index + 1, cells };
  });

  return rows.reverse();
}

export interface MetricSample {
  /** Índice da avaliação na ordem cronológica — posição no eixo X. */
  index: number;
  value: number;
  assessedOn: string;
}

export interface MetricSeries {
  metric: AssessmentMetric;
  /** Só as avaliações que mediram a métrica; a linha atravessa as lacunas. */
  samples: MetricSample[];
  min: number;
  max: number;
  latest: MetricSample | null;
  /** Variação entre as duas últimas amostras da própria métrica. */
  delta: number | null;
}

export function buildSeries(
  assessments: BodyAssessment[],
  metrics: AssessmentMetric[],
): MetricSeries[] {
  const chronological = sortByDateAsc(assessments);

  return metrics.map((metric) => {
    const samples: MetricSample[] = [];
    chronological.forEach((assessment, index) => {
      const value = metric.read(assessment);
      if (value !== null) {
        samples.push({ index, value, assessedOn: assessment.assessedOn });
      }
    });

    const values = samples.map((sample) => sample.value);
    const latest = samples.at(-1) ?? null;
    const previous = samples.at(-2) ?? null;

    return {
      metric,
      samples,
      min: values.length > 0 ? Math.min(...values) : 0,
      max: values.length > 0 ? Math.max(...values) : 0,
      latest,
      delta:
        latest && previous
          ? roundTo(latest.value - previous.value, metric.decimals)
          : null,
    };
  });
}

const monthFormatter = new Intl.DateTimeFormat("pt-BR", {
  month: "short",
  year: "2-digit",
  timeZone: "UTC",
});

/** "fev 25" — rótulo curto do eixo X e do período no subtítulo.
 * Montado por partes porque o pt-BR formata o conjunto como "fev. de 25". */
export function formatShortMonth(assessedOn: string) {
  const parsed = Date.parse(`${assessedOn}T00:00:00Z`);
  if (Number.isNaN(parsed)) return assessedOn;

  const parts = monthFormatter.formatToParts(parsed);
  const month = parts.find((part) => part.type === "month")?.value ?? "";
  const year = parts.find((part) => part.type === "year")?.value ?? "";
  return `${month.replace(".", "").toLowerCase()} ${year}`;
}

export function formatPeriod(assessments: BodyAssessment[]) {
  const chronological = sortByDateAsc(assessments);
  const first = chronological[0];
  const last = chronological.at(-1);
  if (!first || !last) return null;

  const start = formatShortMonth(first.assessedOn);
  const end = formatShortMonth(last.assessedOn);
  return start === end ? start : `${start} – ${end}`;
}
