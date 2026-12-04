import type {
  HealthcarePlan,
  IndicatorMonth,
  IndicatorOrigin,
  IndicatorTotals,
} from "../../api/types";

/** Períodos prontos da tela. O valor vai na URL (`?periodo=`). */
export type PeriodPreset = "mes" | "mes-passado" | "3m" | "6m" | "ano" | "personalizado";

export const periodOptions: readonly { value: PeriodPreset; label: string }[] = [
  { value: "mes", label: "Este mês" },
  { value: "mes-passado", label: "Mês passado" },
  { value: "3m", label: "Últimos 3 meses" },
  { value: "6m", label: "Últimos 6 meses" },
  { value: "ano", label: "Este ano" },
  { value: "personalizado", label: "Personalizado" },
];

/** O mês fechado é o padrão: é o que responde "quanto faturei no mês". */
export const defaultPeriod: PeriodPreset = "mes-passado";

/** Mesmo limite de `GET /indicators`. */
export const maxPeriodDays = 366;

/** Dias locais da clínica (YYYY-MM-DD), inclusivos. */
export interface DateRange {
  from: string;
  to: string;
}

export type PeriodResolution =
  | { ok: true; range: DateRange; compare: DateRange; compareLabel: string }
  | { ok: false; message: string };

const monthNames = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
] as const;

const millisecondsPerDay = 86_400_000;

export function isPeriodPreset(value: string | null): value is PeriodPreset {
  return periodOptions.some((option) => option.value === value);
}

/** Aceita só um dia que existe no calendário, no formato YYYY-MM-DD. */
function parseDay(value: string | null | undefined) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? "");
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  // Em UTC: a conta de dias não pode depender do fuso de quem abre a tela.
  const date = new Date(Date.UTC(year, month - 1, day));
  const valid =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return valid ? date : null;
}

function toDay(date: Date) {
  return date.toISOString().slice(0, 10);
}

function addDays(day: string, amount: number) {
  const date = parseDay(day)!;
  return toDay(new Date(date.getTime() + amount * millisecondsPerDay));
}

/** Mesmo dia em outro mês; 31 de março menos um mês vira o último dia de fevereiro. */
function shiftMonths(day: string, amount: number) {
  const date = parseDay(day)!;
  const first = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + amount, 1));
  const lastDay = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  first.setUTCDate(Math.min(date.getUTCDate(), lastDay));
  return toDay(first);
}

function startOfMonth(day: string) {
  return `${day.slice(0, 7)}-01`;
}

function endOfMonth(day: string) {
  return addDays(shiftMonths(startOfMonth(day), 1), -1);
}

function daysBetween(from: string, to: string) {
  return Math.round((parseDay(to)!.getTime() - parseDay(from)!.getTime()) / millisecondsPerDay) + 1;
}

function monthName(day: string) {
  return monthNames[Number(day.slice(5, 7)) - 1];
}

/**
 * Período pedido e o período de comparação, que a API devolve em `previous`.
 * `today` é o dia de hoje no fuso da clínica.
 */
export function resolvePeriod(
  preset: PeriodPreset,
  today: string,
  custom?: { from: string | null; to: string | null },
): PeriodResolution {
  if (preset === "mes-passado") {
    const from = startOfMonth(shiftMonths(today, -1));
    const compareFrom = shiftMonths(from, -1);
    return {
      ok: true,
      range: { from, to: endOfMonth(from) },
      compare: { from: compareFrom, to: endOfMonth(compareFrom) },
      compareLabel: `vs. ${monthName(compareFrom)}`,
    };
  }

  if (preset === "mes" || preset === "3m" || preset === "6m") {
    const months = preset === "mes" ? 1 : preset === "3m" ? 3 : 6;
    const from = startOfMonth(shiftMonths(today, -(months - 1)));
    const compare = { from: shiftMonths(from, -months), to: shiftMonths(today, -months) };
    return {
      ok: true,
      range: { from, to: today },
      compare,
      compareLabel:
        months === 1
          ? `vs. mesmo período de ${monthName(compare.from)}`
          : `vs. os ${months} meses anteriores`,
    };
  }

  if (preset === "ano") {
    const from = `${today.slice(0, 4)}-01-01`;
    return {
      ok: true,
      range: { from, to: today },
      compare: { from: shiftMonths(from, -12), to: shiftMonths(today, -12) },
      compareLabel: `vs. mesmo período de ${Number(today.slice(0, 4)) - 1}`,
    };
  }

  const from = parseDay(custom?.from) ? custom!.from! : null;
  const to = parseDay(custom?.to) ? custom!.to! : null;
  if (!from || !to) return { ok: false, message: "Informe as duas datas do período." };
  if (from > to) {
    return { ok: false, message: "A data inicial deve ser anterior ou igual à final." };
  }
  const length = daysBetween(from, to);
  if (length > maxPeriodDays) {
    return { ok: false, message: `O período pode ter no máximo ${maxPeriodDays} dias.` };
  }
  // Sem mês de referência, compara com a janela de mesmo tamanho logo antes.
  const compareTo = addDays(from, -1);
  return {
    ok: true,
    range: { from, to },
    compare: { from: addDays(compareTo, -(length - 1)), to: compareTo },
    compareLabel: length === 1 ? "vs. o dia anterior" : `vs. os ${length} dias anteriores`,
  };
}

/** "1 a 30 de novembro de 2026", "1 de outubro a 4 de dezembro de 2026". */
export function formatRange({ from, to }: DateRange) {
  const [fromDay, toDayNumber] = [Number(from.slice(8)), Number(to.slice(8))];
  const [fromYear, toYear] = [from.slice(0, 4), to.slice(0, 4)];
  const end = `${toDayNumber} de ${monthName(to)} de ${toYear}`;
  if (from === to) return end;
  if (from.slice(0, 7) === to.slice(0, 7)) return `${fromDay} a ${end}`;
  if (fromYear === toYear) return `${fromDay} de ${monthName(from)} a ${end}`;
  return `${fromDay} de ${monthName(from)} de ${fromYear} a ${end}`;
}

export function buildIndicatorsPath(range: DateRange, compare: DateRange, doctorId?: string) {
  const params = new URLSearchParams({
    from: range.from,
    to: range.to,
    compareFrom: compare.from,
    compareTo: compare.to,
  });
  if (doctorId) params.set("doctorId", doctorId);
  return `/indicators?${params.toString()}`;
}

/** "2026-01" → "jan". Escrito à mão: a abreviação do navegador vem com ponto ("jan."). */
export function monthShortLabel(month: string) {
  return monthNames[Number(month.slice(5, 7)) - 1]?.slice(0, 3) ?? month;
}

/** "2026-11" → "novembro de 2026". */
export function monthLongLabel(month: string) {
  const name = monthNames[Number(month.slice(5, 7)) - 1];
  return name ? `${name} de ${month.slice(0, 4)}` : month;
}

/** Quais meses do gráfico pertencem ao período escolhido. */
export function highlightedMonths(months: readonly IndicatorMonth[], range: DateRange) {
  const [first, last] = [range.from.slice(0, 7), range.to.slice(0, 7)];
  return months.map(({ month }) => month >= first && month <= last);
}

export interface ChartScale {
  step: number;
  top: number;
  ticks: number[];
}

/**
 * Eixo com quatro ou cinco marcas redondas (1, 2, 2,5, 5 ou 10 vezes uma potência de dez).
 * Contagens usam passo inteiro: não existe meio paciente.
 */
export function niceScale(max: number, { integer = false } = {}): ChartScale {
  // Gráfico sem nenhum valor: um eixo mínimo, em vez de marcas fracionárias sem sentido.
  if (!(max > 0)) return { step: 1, top: 1, ticks: [0, 1] };
  const raw = Math.max(max, integer ? 4 : 1) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / magnitude;
  let step = (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10) * magnitude;
  if (integer) step = Math.max(1, Math.ceil(step));
  const top = step * Math.max(1, Math.ceil(max / step));
  const ticks: number[] = [];
  for (let value = 0; value <= top + step / 1000; value += step) ticks.push(value);
  return { step, top, ticks };
}

const integerFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const moneyFormat = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
});
const compactFormat = new Intl.NumberFormat("pt-BR", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const percentFormat = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });

export function formatInteger(value: number) {
  return integerFormat.format(value);
}

/** Reais sem centavos: é número de leitura, não de conferência. */
export function formatMoney(value: number) {
  return moneyFormat.format(value);
}

/** "27,7 mil": cabe no topo da coluna e nas marcas do eixo. */
export function formatCompact(value: number) {
  return compactFormat.format(value);
}

export function formatShare(part: number, total: number) {
  return percentFormat.format(total > 0 ? part / total : 0);
}

export function formatMinutes(value: number) {
  return `${integerFormat.format(value)} min`;
}

export interface Delta {
  direction: "up" | "down" | "same";
  amount: number;
}

export function describeDelta(current: number, previous: number): Delta {
  const difference = Math.round(current - previous);
  return {
    direction: difference > 0 ? "up" : difference < 0 ? "down" : "same",
    amount: Math.abs(difference),
  };
}

export function revenueOf(totals: Pick<IndicatorTotals, "privateRevenue" | "planRevenue">) {
  return totals.privateRevenue + totals.planRevenue;
}

/** Realizadas que entram no faturamento. */
export function pricedCompleted(totals: IndicatorTotals) {
  return Math.max(0, totals.completed - totals.unpricedCompleted);
}

/** Valor médio só entre as consultas com valor: as sem valor não baixam a média. */
export function averageTicket(totals: IndicatorTotals) {
  const priced = pricedCompleted(totals);
  return priced > 0 ? revenueOf(totals) / priced : null;
}

/**
 * Se há algum valor para mostrar. Sem nenhuma consulta com valor no período nem
 * faturamento em nenhum mês do ano, a tabela de valores ainda não foi usada.
 */
export function hasRevenueData(current: IndicatorTotals, months: readonly IndicatorMonth[]) {
  return (
    revenueOf(current) > 0 ||
    pricedCompleted(current) > 0 ||
    months.some((month) => revenueOf(month) > 0)
  );
}

export interface OriginRow {
  key: string;
  name: string;
  completed: number;
  revenue: number;
}

/** Particular primeiro, depois os convênios do maior faturamento para o menor. */
export function originRows(
  origins: readonly IndicatorOrigin[],
  catalog: readonly HealthcarePlan[],
): OriginRow[] {
  const names = new Map(catalog.map((plan) => [plan.id, plan.name]));
  return origins
    .map((origin) => ({
      key: origin.healthcarePlanId ?? "particular",
      name:
        origin.healthcarePlanId === null
          ? "Particular"
          : (names.get(origin.healthcarePlanId) ?? "Convênio fora do catálogo"),
      completed: origin.completed,
      revenue: origin.revenue,
      isPrivate: origin.healthcarePlanId === null,
    }))
    .sort(
      (first, second) =>
        Number(second.isPrivate) - Number(first.isPrivate) ||
        second.revenue - first.revenue ||
        first.name.localeCompare(second.name, "pt-BR"),
    )
    .map(({ key, name, completed, revenue }) => ({ key, name, completed, revenue }));
}
