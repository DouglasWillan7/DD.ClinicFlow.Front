import { addDays, format } from "date-fns";
import type { DoctorScheduleBlock } from "../../api/types";
import { parseDateOnly } from "./appointmentLabels";
import { formatBlockPeriod, isFullDayBlock } from "./blockPeriods";

export interface UpcomingBlockChip {
  key: string;
  /** Data que o chip abre na agenda (a primeira, num intervalo). */
  date: string;
  label: string;
  /** Nome acessível completo, com o motivo. */
  description: string;
  reason: string | null;
  /** Os bloqueios que o chip resume, em ordem de data: um só, ou os dias do intervalo. */
  blocks: DoctorScheduleBlock[];
}

/** Dias inteiros seguidos com o mesmo motivo: o que a tela mostra e libera como um período. */
export interface BlockRun {
  first: DoctorScheduleBlock;
  last: DoctorScheduleBlock;
  blocks: DoctorScheduleBlock[];
}

function shortDate(value: string) {
  return `${value.slice(8, 10)}/${value.slice(5, 7)}`;
}

function nextDay(value: string) {
  const parsed = parseDateOnly(value);
  return parsed ? format(addDays(parsed, 1), "yyyy-MM-dd") : null;
}

/** Se `next` emenda em `previous`: dia inteiro, no dia seguinte, com o mesmo motivo. */
function continuesRun(previous: DoctorScheduleBlock, next: DoctorScheduleBlock) {
  return (
    isFullDayBlock(next) &&
    isFullDayBlock(previous) &&
    (next.reason ?? null) === (previous.reason ?? null) &&
    nextDay(previous.date) === next.date
  );
}

/** "21/12–04/01", o intervalo de um período como aparece nos chips. */
export function formatRunDates(run: Pick<BlockRun, "first" | "last">) {
  return `${shortDate(run.first.date)}–${shortDate(run.last.date)}`;
}

/**
 * O período a que um bloqueio de dia inteiro pertence: ele e os dias inteiros vizinhos, sem
 * buraco e com o mesmo motivo. É a mesma regra dos chips, para a tela liberar exatamente o
 * intervalo que mostra. Bloqueio de horário é sempre um período de um só.
 */
export function findBlockRun(blocks: DoctorScheduleBlock[], block: DoctorScheduleBlock): BlockRun {
  if (!isFullDayBlock(block)) return { first: block, last: block, blocks: [block] };
  const fullDays = blocks
    .filter(isFullDayBlock)
    .sort((first, second) => first.date.localeCompare(second.date));
  const index = fullDays.findIndex((candidate) => candidate.id === block.id);
  if (index < 0) return { first: block, last: block, blocks: [block] };
  let start = index;
  while (start > 0 && continuesRun(fullDays[start - 1], fullDays[start])) start -= 1;
  let end = index;
  while (end < fullDays.length - 1 && continuesRun(fullDays[end], fullDays[end + 1])) end += 1;
  const run = fullDays.slice(start, end + 1);
  return { first: run[0], last: run[run.length - 1], blocks: run };
}

/**
 * Próximas ausências para os chips do calendário. Dias inteiros seguidos com o mesmo motivo
 * viram um intervalo ("15/12–19/12"), para férias não encherem o cartão de chips.
 */
export function summarizeUpcomingBlocks(
  blocks: DoctorScheduleBlock[],
  today: string,
): UpcomingBlockChip[] {
  const future = blocks
    .filter((block) => block.date >= today)
    .sort((first, second) =>
      first.date === second.date
        ? (first.startLocal ?? "").localeCompare(second.startLocal ?? "")
        : first.date.localeCompare(second.date),
    );

  const chips: UpcomingBlockChip[] = [];
  let run: BlockRun | null = null;

  function flush() {
    if (!run) return;
    const { first, last, blocks: runBlocks } = run;
    const reason = first.reason ? `, ${first.reason}` : "";
    const shared = { date: first.date, reason: first.reason ?? null, blocks: runBlocks };
    chips.push(
      first === last
        ? {
            ...shared,
            key: first.id,
            label: `${shortDate(first.date)} · ${formatBlockPeriod(first)}`,
            description: `${shortDate(first.date)}, ${formatBlockPeriod(first).toLocaleLowerCase("pt-BR")}${reason}`,
          }
        : {
            ...shared,
            key: `${first.id}-${last.id}`,
            label: `${formatRunDates(run)} · Dia inteiro`,
            description: `De ${shortDate(first.date)} a ${shortDate(last.date)}, dia inteiro${reason}`,
          },
    );
    run = null;
  }

  for (const block of future) {
    if (run && continuesRun(run.last, block)) {
      run.last = block;
      run.blocks.push(block);
      continue;
    }
    flush();
    run = { first: block, last: block, blocks: [block] };
  }
  flush();
  return chips;
}
