import type { AvailabilityDay } from "../../api/types";
import { availabilityStatusLabels } from "./appointmentLabels";

export interface CalendarAvailabilityState {
  available: boolean;
  selected: boolean;
  withoutSlots: boolean;
  /** Dia futuro bloqueado inteiro (ou com toda a grade coberta por períodos). */
  blocked: boolean;
  /** Dia futuro com algum período bloqueado e horários ainda livres. */
  partiallyBlocked: boolean;
  status: string;
}

export function getDateOnlyInTimeZone(timeZoneId: string, instant: Date) {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timeZoneId,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(instant);
    const values = Object.fromEntries(
      parts
        .filter((part) => ["year", "month", "day"].includes(part.type))
        .map((part) => [part.type, part.value]),
    );
    if (!values.year || !values.month || !values.day) return null;
    return `${values.year}-${values.month}-${values.day}`;
  } catch {
    return null;
  }
}

export function getCalendarAvailabilityState({
  date,
  availability,
  clinicToday,
  selectedDate,
  alwaysSelectable = false,
  keepSelection = false,
  blockedSelectable = false,
}: {
  date: string;
  availability: AvailabilityDay | undefined;
  clinicToday: string | null;
  selectedDate: string | null;
  /**
   * Agenda: o dia abre mesmo passado, lotado ou sem agenda, porque tem consultas para mostrar
   * ou é hoje. No agendamento só abre o dia com horário livre.
   */
  alwaysSelectable?: boolean;
  /**
   * Marca o dia escolhido mesmo indisponível. Na Agenda ele é o dia aberto na tela, e
   * continua sendo depois de bloqueado; no agendamento só um dia com horário vale.
   */
  keepSelection?: boolean;
  /** Na Agenda o dia bloqueado abre, para ver quem ficou marcado e liberar o bloqueio. */
  blockedSelectable?: boolean;
}): CalendarAvailabilityState {
  const past = clinicToday !== null && date < clinicToday;
  const hasRealSlots = Boolean(availability?.slots.length);
  const blocked = !past && availability?.status === "Blocked";
  const available =
    alwaysSelectable ||
    (!past &&
      ((availability?.status === "Available" && hasRealSlots) ||
        (blockedSelectable && blocked)));
  const withoutSlots =
    !past &&
    (availability?.status === "Full" ||
      (availability?.status === "Available" && !hasRealSlots));
  const status = past
    ? "data passada"
    : availability?.status === "Available" && !hasRealSlots
      ? "sem horários"
      : availability
        ? availabilityStatusLabels[availability.status].toLocaleLowerCase(
            "pt-BR",
          )
        : "indisponível";

  return {
    available,
    selected: (available || keepSelection) && date === selectedDate,
    withoutSlots,
    blocked,
    partiallyBlocked:
      !past &&
      availability?.status === "Available" &&
      Boolean(availability.blockedPeriods?.length),
    status,
  };
}
