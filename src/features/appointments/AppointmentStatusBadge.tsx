import type { Appointment, AppointmentStatus } from "../../api/types";
import { StatusBadge } from "../../components/StatusBadge";
import {
  appointmentStatusLabel,
  hasConfirmedAttendance,
} from "./appointmentStatus";
import { appointmentStatusVisual } from "./appointmentStatusVisual";

/**
 * Estado da consulta em pílula, com o rótulo em pt-BR de `appointmentStatus.ts`. Quem passa
 * `attendanceConfirmedAtUtc` mostra também a resposta do paciente ao lembrete.
 */
export function AppointmentStatusBadge({
  status,
  attendanceConfirmedAtUtc,
  className,
}: {
  status: AppointmentStatus;
  attendanceConfirmedAtUtc?: Appointment["attendanceConfirmedAtUtc"];
  className?: string;
}) {
  const appointment = { status, attendanceConfirmedAtUtc };
  const { tone, icon } = appointmentStatusVisual(
    status,
    hasConfirmedAttendance(appointment),
  );
  return (
    <StatusBadge tone={tone} icon={icon} className={className}>
      {appointmentStatusLabel(appointment)}
    </StatusBadge>
  );
}
