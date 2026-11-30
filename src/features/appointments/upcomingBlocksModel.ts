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
}

function shortDate(value: string) {
  return `${value.slice(8, 10)}/${value.slice(5, 7)}`;
}

function nextDay(value: string) {
  const parsed = parseDateOnly(value);
  return parsed ? format(addDays(parsed, 1), "yyyy-MM-dd") : null;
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
  let run: { first: DoctorScheduleBlock; last: DoctorScheduleBlock } | null = null;

  function flush() {
    if (!run) return;
    const { first, last } = run;
    const reason = first.reason ? `, ${first.reason}` : "";
    chips.push(
      first === last
        ? {
            key: first.id,
            date: first.date,
            label: `${shortDate(first.date)} · ${formatBlockPeriod(first)}`,
            description: `${shortDate(first.date)}, ${formatBlockPeriod(first).toLocaleLowerCase("pt-BR")}${reason}`,
          }
        : {
            key: `${first.id}-${last.id}`,
            date: first.date,
            label: `${shortDate(first.date)}–${shortDate(last.date)} · Dia inteiro`,
            description: `De ${shortDate(first.date)} a ${shortDate(last.date)}, dia inteiro${reason}`,
          },
    );
    run = null;
  }

  for (const block of future) {
    const continues =
      run &&
      isFullDayBlock(block) &&
      isFullDayBlock(run.last) &&
      (block.reason ?? null) === (run.last.reason ?? null) &&
      nextDay(run.last.date) === block.date;
    if (continues && run) {
      run.last = block;
      continue;
    }
    flush();
    run = { first: block, last: block };
  }
  flush();
  return chips;
}
