import type { DoctorSchedule } from "../../api/types";
import { scheduleDays } from "../clinic/scheduleForm";

/** "08:00:00" → "08:00". */
function shortTime(value: string) {
  return value.slice(0, 5);
}

/** "Segunda-feira" → "Segunda"; sábado e domingo ficam como estão. */
function shortDay(label: string) {
  return label.replace("-feira", "");
}

/**
 * Semana padrão em linhas: dias seguidos com os mesmos horários viram uma linha só
 * ("Segunda a sexta"), na ordem da semana.
 */
export function summarizeWeek(schedule: Pick<DoctorSchedule, "intervals">) {
  const rows: Array<{ label: string; hours: string }> = [];
  let run: { first: string; last: string; hours: string } | undefined;
  const flush = () => {
    if (!run) return;
    rows.push({
      label:
        run.first === run.last
          ? run.first
          : `${shortDay(run.first)} a ${shortDay(run.last).toLocaleLowerCase("pt-BR")}`,
      hours: run.hours,
    });
    run = undefined;
  };
  for (const day of scheduleDays) {
    const hours = schedule.intervals
      .filter((interval) => interval.dayOfWeek === day.value)
      .sort((left, right) => left.startLocal.localeCompare(right.startLocal))
      .map((interval) => `${shortTime(interval.startLocal)}–${shortTime(interval.endLocal)}`)
      .join(" · ");
    if (!hours) {
      flush();
    } else if (run && run.hours === hours) {
      run.last = day.label;
    } else {
      flush();
      run = { first: day.label, last: day.label, hours };
    }
  }
  flush();
  return rows;
}
