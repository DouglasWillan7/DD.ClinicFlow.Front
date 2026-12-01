import { formatInTimeZone } from "date-fns-tz";
import type {
  Appointment,
  DoctorScheduleBlock,
  DoctorScheduleInterval,
} from "../../api/types";
import {
  buildBlockPeriodOptions,
  countOpenAppointmentsInRange,
  formatTimeRange,
  isFullDayBlock,
  timeToMinutes,
  type BlockPeriodChoice,
  type TimeRange,
} from "./blockPeriods";
import { findBlockRun, formatRunDates, type BlockRun } from "./upcomingBlocksModel";

export interface DayBlockRemoval {
  block: DoctorScheduleBlock;
  label: string;
  hint: string;
}

export interface DayBlockOption {
  value: Exclude<BlockPeriodChoice, "custom">;
  label: string;
  hint: string;
  range: TimeRange | null;
  /** Consultas em aberto do dia que ficariam dentro do bloqueio. */
  affectedAppointments: number;
}

export interface DayBlockMenu {
  removals: DayBlockRemoval[];
  /**
   * Liberar de uma vez o período a que o dia pertence (dias inteiros seguidos com o mesmo
   * motivo); `null` quando o dia não faz parte de um.
   */
  runRemoval: { run: BlockRun; label: string; hint: string } | null;
  options: DayBlockOption[];
  /** "Bloquear vários dias…": o dia ainda pode começar um bloqueio com data final. */
  canBlockRange: boolean;
}

const optionLabels: Record<DayBlockOption["value"], string> = {
  fullDay: "Bloquear dia inteiro",
  morning: "Bloquear manhã",
  afternoon: "Bloquear tarde",
};

/**
 * O que o botão direito oferece num dia do calendário: liberar cada bloqueio da data (e o
 * período inteiro, quando o dia faz parte de um) e bloquear o que ainda está livre. Horário
 * livre e vários dias ficam no popover "Bloquear", que tem os campos; dia sem grade não
 * oferece bloqueio, porque não há o que tirar da agenda.
 */
export function buildDayBlockMenu({
  date,
  intervals,
  blocks,
  appointments,
  timeZone,
}: {
  /** yyyy-MM-dd */
  date: string;
  intervals: DoctorScheduleInterval[];
  blocks: DoctorScheduleBlock[];
  /** Consultas do médico; só as da data contam. */
  appointments: Appointment[];
  timeZone: string;
}): DayBlockMenu {
  const dayBlocks = blocks
    .filter((block) => block.date === date)
    .sort((first, second) =>
      isFullDayBlock(first)
        ? -1
        : isFullDayBlock(second)
          ? 1
          : timeToMinutes(first.startLocal!) - timeToMinutes(second.startLocal!),
    );
  const removals = dayBlocks.map((block): DayBlockRemoval =>
    isFullDayBlock(block)
      ? { block, label: "Remover bloqueio do dia", hint: block.reason ?? "Dia inteiro" }
      : {
          block,
          label: `Remover bloqueio ${formatTimeRange(block.startLocal!, block.endLocal!)}`,
          hint: block.reason ?? "Sem motivo informado",
        },
  );

  const periodOptions = buildBlockPeriodOptions({ date, intervals, blocks });
  const hasSchedule = periodOptions.some(
    (option) => option.value === "morning" || option.value === "afternoon",
  );
  const dayAppointments = appointments.filter(
    (appointment) =>
      formatInTimeZone(appointment.startUtc, timeZone, "yyyy-MM-dd") === date,
  );
  const options = hasSchedule
    ? periodOptions.flatMap((option): DayBlockOption[] =>
        option.value === "custom" || option.disabled
          ? []
          : [
              {
                value: option.value,
                label: optionLabels[option.value],
                hint: option.hint,
                range: option.range,
                affectedAppointments: countOpenAppointmentsInRange({
                  appointments: dayAppointments,
                  range: option.range,
                  timeZone,
                }),
              },
            ],
      )
    : [];

  const fullDayBlock = dayBlocks.find(isFullDayBlock);
  const run = fullDayBlock ? findBlockRun(blocks, fullDayBlock) : null;
  const runRemoval =
    run && run.blocks.length > 1
      ? {
          run,
          label: `Remover bloqueio de ${formatRunDates(run).replace("–", " a ")}`,
          hint: [`${run.blocks.length} dias`, fullDayBlock?.reason].filter(Boolean).join(" · "),
        }
      : null;

  return {
    removals,
    runRemoval,
    options,
    // Com o dia já bloqueado por inteiro não há de onde começar; sem grade, nada a tirar.
    canBlockRange: hasSchedule && !fullDayBlock,
  };
}
