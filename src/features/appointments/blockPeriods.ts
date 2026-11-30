import { getDay } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import type {
  Appointment,
  DoctorScheduleBlock,
  DoctorScheduleInterval,
  ScheduleDay,
} from "../../api/types";
import { parseDateOnly } from "./appointmentLabels";
import { isAppointmentTerminal } from "./appointmentStatus";

/** O que bloquear no dia aberto na agenda. */
export type BlockPeriodChoice = "fullDay" | "morning" | "afternoon" | "custom";

/** Horários em "HH:mm", hora local da clínica, fim exclusivo. */
export interface TimeRange {
  start: string;
  end: string;
}

export interface BlockPeriodOption {
  value: BlockPeriodChoice;
  label: string;
  /** Horário que o atalho bloqueia ("08:00–12:00") ou uma dica curta. */
  hint: string;
  /** Faixa dos atalhos de manhã e tarde; `null` no dia inteiro e no horário livre. */
  range: TimeRange | null;
  disabled: boolean;
}

const weekDays: ScheduleDay[] = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/** Manhã termina e tarde começa ao meio-dia, qualquer que seja a grade do médico. */
const midday = 12 * 60;
const endOfDay = 24 * 60;

export function timeToMinutes(time: string) {
  const match = /^(\d{2}):(\d{2})/.exec(time);
  if (!match) return Number.NaN;
  return Number(match[1]) * 60 + Number(match[2]);
}

function minutesToTime(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(
    minutes % 60,
  ).padStart(2, "0")}`;
}

export function formatTimeRange(start: string, end: string) {
  return `${start.slice(0, 5)}–${end.slice(0, 5)}`;
}

/** Uma API anterior aos períodos não manda horário: o bloqueio dela é do dia inteiro. */
export function isFullDayBlock(block: Pick<DoctorScheduleBlock, "startLocal" | "endLocal">) {
  return !block.startLocal || !block.endLocal;
}

/** "Dia inteiro" ou "14:00–18:00". */
export function formatBlockPeriod(block: Pick<DoctorScheduleBlock, "startLocal" | "endLocal">) {
  return isFullDayBlock(block)
    ? "Dia inteiro"
    : formatTimeRange(block.startLocal!, block.endLocal!);
}

function blockRange(block: DoctorScheduleBlock) {
  return isFullDayBlock(block)
    ? { start: 0, end: endOfDay }
    : { start: timeToMinutes(block.startLocal!), end: timeToMinutes(block.endLocal!) };
}

function overlapsAny(range: TimeRange, blocks: DoctorScheduleBlock[]) {
  const start = timeToMinutes(range.start);
  const end = timeToMinutes(range.end);
  return blocks.some((block) => {
    const existing = blockRange(block);
    return start < existing.end && existing.start < end;
  });
}

/** Trecho da grade do dia dentro de [from, to), do primeiro início ao último fim. */
function clipIntervals(
  intervals: DoctorScheduleInterval[],
  from: number,
  to: number,
): TimeRange | null {
  let start = Number.POSITIVE_INFINITY;
  let end = Number.NEGATIVE_INFINITY;
  for (const interval of intervals) {
    const clippedStart = Math.max(timeToMinutes(interval.startLocal), from);
    const clippedEnd = Math.min(timeToMinutes(interval.endLocal), to);
    if (!(clippedStart < clippedEnd)) continue;
    start = Math.min(start, clippedStart);
    end = Math.max(end, clippedEnd);
  }
  return Number.isFinite(start)
    ? { start: minutesToTime(start), end: minutesToTime(end) }
    : null;
}

/**
 * Opções de bloqueio do dia. Manhã e tarde só aparecem quando o médico atende naquele turno e
 * já trazem o horário da grade dele, para a recepção ver exatamente o que vai sair da agenda.
 * Opção que esbarra num bloqueio da data fica indisponível (o backend recusaria a sobreposição).
 */
export function buildBlockPeriodOptions({
  date,
  intervals,
  blocks,
}: {
  /** yyyy-MM-dd */
  date: string;
  intervals: DoctorScheduleInterval[];
  blocks: DoctorScheduleBlock[];
}): BlockPeriodOption[] {
  const parsed = parseDateOnly(date);
  const weekDay = parsed ? weekDays[getDay(parsed)] : null;
  const dayIntervals = intervals.filter((interval) => interval.dayOfWeek === weekDay);
  const dayBlocks = blocks.filter((block) => block.date === date);
  const dayIsBlocked = dayBlocks.some(isFullDayBlock);

  const options: BlockPeriodOption[] = [
    {
      value: "fullDay",
      label: "Dia inteiro",
      hint: "Todos os horários",
      range: null,
      disabled: dayBlocks.length > 0,
    },
  ];
  const shifts = [
    { value: "morning", label: "Manhã", range: clipIntervals(dayIntervals, 0, midday) },
    { value: "afternoon", label: "Tarde", range: clipIntervals(dayIntervals, midday, endOfDay) },
  ] as const;
  for (const shift of shifts) {
    if (!shift.range) continue;
    options.push({
      value: shift.value,
      label: shift.label,
      hint: formatTimeRange(shift.range.start, shift.range.end),
      range: shift.range,
      disabled: overlapsAny(shift.range, dayBlocks),
    });
  }
  options.push({
    value: "custom",
    label: "Outro horário",
    hint: "Escolha início e fim",
    range: null,
    disabled: dayIsBlocked,
  });
  return options;
}

/** Mensagem de erro do horário livre, ou `null` quando ele é válido. */
export function validateCustomRange(range: TimeRange): string | null {
  const start = timeToMinutes(range.start);
  const end = timeToMinutes(range.end);
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return "Informe o início e o fim do período.";
  }
  if (end <= start) return "O fim do período deve ser depois do início.";
  return null;
}

/**
 * Consultas ainda em aberto do dia que caem no trecho a bloquear (`null` = dia inteiro). O
 * bloqueio não desmarca ninguém: a recepção precisa saber quem remarcar.
 */
export function countOpenAppointmentsInRange({
  appointments,
  range,
  timeZone,
}: {
  appointments: Appointment[];
  range: TimeRange | null;
  timeZone: string;
}) {
  const start = range ? timeToMinutes(range.start) : 0;
  const end = range ? timeToMinutes(range.end) : endOfDay;
  return appointments.filter((appointment) => {
    if (isAppointmentTerminal(appointment.status)) return false;
    const appointmentStart = timeToMinutes(
      formatInTimeZone(appointment.startUtc, timeZone, "HH:mm"),
    );
    const appointmentEnd = timeToMinutes(
      formatInTimeZone(appointment.endUtc, timeZone, "HH:mm"),
    );
    // Consulta que vira a meia-noite termina em "00:00": conta até o fim do dia.
    const effectiveEnd = appointmentEnd > appointmentStart ? appointmentEnd : endOfDay;
    return appointmentStart < end && start < effectiveEnd;
  }).length;
}
