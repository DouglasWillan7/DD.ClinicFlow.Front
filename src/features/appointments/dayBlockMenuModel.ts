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
  options: DayBlockOption[];
}

const optionLabels: Record<DayBlockOption["value"], string> = {
  fullDay: "Bloquear dia inteiro",
  morning: "Bloquear manhã",
  afternoon: "Bloquear tarde",
};

/**
 * O que o botão direito oferece num dia do calendário: liberar cada bloqueio da data e
 * bloquear o que ainda está livre. Horário livre fica no cartão de Ausências, que tem os
 * campos; dia sem grade não oferece bloqueio, porque não há o que tirar da agenda.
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

  return { removals, options };
}
