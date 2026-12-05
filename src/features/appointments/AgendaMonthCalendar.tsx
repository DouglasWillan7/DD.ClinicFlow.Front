import type { MouseEvent, ReactNode } from "react";
import type { AvailabilityDay } from "../../api/types";
import { MonthCalendar } from "./MonthCalendar";

export interface AgendaMonthCalendarProps {
  month: Date;
  selectedDate: string;
  days: AvailabilityDay[];
  timeZoneId: string;
  appointmentDaysSelectable: boolean;
  countByDate: Map<string, number>;
  onMonthChange(month: Date): void;
  onDateChange(date: string): void;
  onDayContextMenu?(date: string, event: MouseEvent<HTMLElement>): void;
  footer?: ReactNode;
}

/**
 * Calendário da Agenda: marca os dias com consultas e os abre mesmo passados ou sem horário
 * livre, abre sempre o dia de hoje e abre os dias bloqueados, que ganham marca própria.
 */
export function AgendaMonthCalendar(props: AgendaMonthCalendarProps) {
  return (
    <MonthCalendar titleId="agenda-month-title" keepSelection showBlocks {...props} />
  );
}
