import type {
  ClinicalReferenceState,
  ExamComparisonPoint,
  ExamComparisonSeries,
  PatientExamComparison,
} from "../../../api/types";
import { normalizeClinicalReferenceState } from "./clinicalReport";

export type ExamComparisonPointTransport = Omit<ExamComparisonPoint, "referenceState"> & {
  referenceState: string | null | undefined;
};

export type ExamComparisonSeriesTransport = Omit<ExamComparisonSeries, "points"> & {
  points?: ExamComparisonPointTransport[] | null;
};

export interface PatientExamComparisonTransport {
  series?: ExamComparisonSeriesTransport[] | null;
}

export function normalizePatientExamComparison(
  payload: PatientExamComparisonTransport,
): PatientExamComparison {
  return {
    series: (payload.series ?? []).map((series) => ({
      ...series,
      points: (series.points ?? []).map((point) => ({
        ...point,
        referenceState: normalizeClinicalReferenceState(point.referenceState),
      })),
    })),
  };
}

export type ExamComparisonScope = "all" | "altered" | "repeated";

export const examComparisonScopes: readonly { value: ExamComparisonScope; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "altered", label: "Fora da referência" },
  { value: "repeated", label: "Com mais de uma coleta" },
];

export interface ExamComparisonFilters {
  search: string;
  scope: ExamComparisonScope;
  /** Só as séries que têm resultado neste laudo (quem chega por "Comparar com outras coletas"). */
  examId?: string | null;
}

/** Elevado ou baixo; limítrofe é aviso e não conta como fora da referência. */
export function isOutsideReference(state: ClinicalReferenceState): boolean {
  return state === "elevado" || state === "baixo";
}

function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}

export function filterComparisonSeries(
  series: ExamComparisonSeries[],
  filters: ExamComparisonFilters,
): ExamComparisonSeries[] {
  const search = normalizeSearch(filters.search);
  return series.filter((item) => {
    if (filters.examId && !item.points.some((point) => point.examId === filters.examId)) {
      return false;
    }
    if (search && !normalizeSearch(`${item.name} ${item.subtitle ?? ""}`).includes(search)) {
      return false;
    }
    if (filters.scope === "repeated") return item.points.length > 1;
    if (filters.scope === "altered") {
      const latest = item.points.at(-1);
      return latest ? isOutsideReference(latest.referenceState) : false;
    }
    return true;
  });
}

/** Datas com coleta nas séries dadas, da mais antiga para a mais recente. */
export function collectionDates(series: ExamComparisonSeries[]): string[] {
  const dates = new Set<string>();
  series.forEach((item) => item.points.forEach((point) => dates.add(point.date)));
  return [...dates].sort();
}

/** Resultados da série numa coleta. Quase sempre um; dois laudos no mesmo dia dão dois. */
export function pointsOn(series: ExamComparisonSeries, date: string): ExamComparisonPoint[] {
  return series.points.filter((point) => point.date === date);
}

const deltaFormatter = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

/** "+12,5%" ou "−3%": uma casa basta numa tabela; o sinal de menos é o tipográfico. */
export function formatComparisonDelta(deltaPercent: number | null): string | null {
  if (deltaPercent === null) return null;
  const rounded = Math.round(Math.abs(deltaPercent) * 10) / 10;
  if (rounded === 0) return "0%";
  return `${deltaPercent > 0 ? "+" : "−"}${deltaFormatter.format(rounded)}%`;
}

/** "Soro · mg/dL": o que distingue duas séries de mesmo nome. */
export function seriesDetail(series: ExamComparisonSeries): string | null {
  const parts = [series.subtitle, series.unit].filter((part): part is string => Boolean(part?.trim()));
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function valueWithUnit(valueText: string, unit: string | null): string {
  return unit ? `${valueText} ${unit}` : valueText;
}

/*
 * Cores das séries no gráfico. São identidade, nunca significado: por isso a paleta não tem
 * vermelho, que nesta tela quer dizer "fora da referência".
 */
const seriesPalette = [
  "#3b5bfe", "#f0a12e", "#35b7cd", "#2f9e57", "#8b5cf6", "#ec4899", "#b45309",
  "#0e7490", "#0369a1", "#7e22ce", "#15803d", "#a16207", "#334155", "#64748b",
];

function hash(text: string): number {
  let value = 0;
  for (let index = 0; index < text.length; index += 1) {
    value = (value * 31 + text.charCodeAt(index)) >>> 0;
  }
  return value;
}

/**
 * A cor sai da chave da série, para ser a mesma em toda visita e não mudar quando um filtro tira
 * outras séries da tela. Duas séries só dividem uma cor depois que a paleta acaba.
 */
export function comparisonColors(series: ExamComparisonSeries[]): Map<string, string> {
  const colors = new Map<string, string>();
  const taken = new Set<number>();
  for (const item of [...series].sort((a, b) => a.key.localeCompare(b.key))) {
    let slot = hash(item.key) % seriesPalette.length;
    for (let tries = 0; tries < seriesPalette.length && taken.has(slot); tries += 1) {
      slot = (slot + 1) % seriesPalette.length;
    }
    taken.add(slot);
    colors.set(item.key, seriesPalette[slot]);
  }
  return colors;
}

export interface ComparisonSample {
  /** Posição da coleta no eixo X (índice em `dates`). */
  index: number;
  value: number;
  point: ExamComparisonPoint;
}

export interface ComparisonChartSeries {
  series: ExamComparisonSeries;
  color: string;
  /** Só os resultados numéricos; a linha atravessa as coletas sem medição. */
  samples: ComparisonSample[];
  min: number;
  max: number;
  latest: ComparisonSample;
}

/** Série com pelo menos dois valores numéricos: com um só não há linha para desenhar. */
export function isChartable(series: ExamComparisonSeries): boolean {
  return series.points.filter((point) => point.numericValue !== null).length > 1;
}

export function buildChartSeries(
  series: ExamComparisonSeries[],
  dates: string[],
  colors: ReadonlyMap<string, string>,
): ComparisonChartSeries[] {
  const indexOf = new Map(dates.map((date, index) => [date, index]));
  return series.filter(isChartable).map((item) => {
    const samples = item.points.flatMap((point) => {
      const index = indexOf.get(point.date);
      return point.numericValue === null || index === undefined
        ? []
        : [{ index, value: point.numericValue, point }];
    });
    const values = samples.map((sample) => sample.value);
    return {
      series: item,
      color: colors.get(item.key) ?? "#64748b",
      samples,
      min: Math.min(...values),
      max: Math.max(...values),
      latest: samples[samples.length - 1],
    };
  });
}

/** O gráfico abre com poucas séries: primeiro as que já saíram da referência alguma vez. */
export function defaultChartSelection(series: ExamComparisonSeries[], limit = 4): string[] {
  const chartable = series.filter(isChartable);
  const altered = chartable.filter((item) =>
    item.points.some((point) => isOutsideReference(point.referenceState)));
  return (altered.length > 0 ? altered : chartable).slice(0, limit).map((item) => item.key);
}
