import clsx from "clsx";
import { formatInTimeZone } from "date-fns-tz";
import { CalendarCheck, CalendarOff, Plus, ShieldCheck, Video } from "lucide-react";
import type { ReactNode } from "react";
import type {
  Appointment,
  AvailabilitySlot,
  DoctorScheduleBlock,
  Member,
} from "../../api/types";
import { isFullDayBlock } from "./blockPeriods";
import { findBlockRun, formatRunDates, type BlockRun } from "./upcomingBlocksModel";
import { appointmentTypeLabels, getInitials } from "./appointmentLabels";
import {
  appointmentStatusLabel,
  canOpenClinicalAppointment,
  hasConfirmedAttendance,
} from "./appointmentStatus";
import { formatFreeSlots, getDoctorName } from "./agendaDoctors";
import type { TimelineRow, TimelineTone } from "./agendaTimeline";
import { appointmentStatusVisual } from "./appointmentStatusVisual";
import styles from "./AgendaPage.module.css";
import { useNavigate } from "../../app/navigation";

export interface DayTimelineProps {
  doctor: Member;
  dayTitle: string;
  freeSlots: number;
  rows: TimelineRow[];
  emptyMessage: string;
  /** Dia inteiro bloqueado: a faixa no topo explica por que não há horário livre. */
  dayBlocked?: boolean;
  /** Ação ao lado dos horários livres ("Bloquear", para quem gerencia a agenda). */
  headerAction?: ReactNode;
  /**
   * Bloqueios do dia com motivo e id, só para quem gerencia a agenda: as faixas ganham o
   * motivo e "Liberar". Sem eles, a faixa mostra só o horário.
   */
  dayBlocks?: DoctorScheduleBlock[];
  onReleaseBlock?(block: DoctorScheduleBlock): void;
  /**
   * Todas as ausências do médico: com elas, o dia inteiro que faz parte de um período (dias
   * seguidos com o mesmo motivo) ganha também o botão que libera o período todo.
   */
  scheduleBlocks?: DoctorScheduleBlock[];
  onReleaseRun?(run: BlockRun): void;
  releasingBlock?: boolean;
  releaseError?: string | null;
  personal?: boolean;
  canOpenConsultation?: boolean;
  canManagePatientAction?: boolean;
  timeZone: string;
  onSelectFreeSlot(slot: AvailabilitySlot): void;
  onManagePatientAction?(appointment: Appointment): void;
}

const toneClass: Record<TimelineTone, string | undefined> = {
  confirmed: undefined,
  pending: styles.pending,
  done: styles.done,
  canceled: styles.canceled,
};

export function DayTimeline({
  doctor,
  dayTitle,
  freeSlots,
  rows,
  emptyMessage,
  dayBlocked = false,
  headerAction,
  dayBlocks = [],
  onReleaseBlock,
  scheduleBlocks = [],
  onReleaseRun,
  releasingBlock = false,
  releaseError = null,
  personal = false,
  canOpenConsultation = false,
  canManagePatientAction = false,
  timeZone,
  onSelectFreeSlot,
  onManagePatientAction,
}: DayTimelineProps) {
  const navigate = useNavigate();
  const hasAppointments = rows.some((row) => row.kind === "appointment");
  const doctorName = getDoctorName(doctor);
  const specialty = doctor.specialty?.trim();
  const fullDayBlock = dayBlocks.find(isFullDayBlock);
  const fullDayRun = fullDayBlock ? findBlockRun(scheduleBlocks, fullDayBlock) : null;

  function blockFor(start: string, end: string) {
    return dayBlocks.find(
      (block) =>
        block.startLocal?.slice(0, 5) === start && block.endLocal?.slice(0, 5) === end,
    );
  }

  function releaseButton(block: DoctorScheduleBlock | undefined, what: string) {
    if (!block || !onReleaseBlock) return null;
    return (
      <button
        type="button"
        className={styles.releaseButton}
        aria-label={`Liberar ${what}`}
        disabled={releasingBlock}
        onClick={() => onReleaseBlock(block)}
      >
        <CalendarCheck size={16} aria-hidden="true" />
        Liberar
      </button>
    );
  }

  return (
    <section
      className={clsx(styles.card, styles.timelineCard)}
      aria-labelledby="agenda-doctor-title"
    >
      {personal ? (
        <header className={styles.personalTimelineHeader}>
          <h1 id="agenda-doctor-title" className={styles.personalTimelineTitle}>
            {dayTitle}
          </h1>
          {headerAction}
        </header>
      ) : (
        <header className={styles.doctorHeader}>
          <span className={styles.doctorAvatar} aria-hidden="true">
            {getInitials(doctorName)}
          </span>
          <span className={styles.doctorIdentity}>
            <h1 id="agenda-doctor-title" className={styles.doctorName}>
              {doctorName}
            </h1>
            <span className={styles.doctorMeta}>
              {specialty ? `${specialty} · ` : ""}
              {dayTitle}
            </span>
          </span>
          <span className={styles.freeSlotsPill}>
            {formatFreeSlots(freeSlots)}
          </span>
          {headerAction}
        </header>
      )}

      {releaseError ? (
        <p className={styles.releaseError} role="alert">
          {releaseError}
        </p>
      ) : null}

      {dayBlocked ? (
        <div className={clsx(styles.blockedBand, styles.dayBlockedBand)} role="status">
          <CalendarOff size={16} aria-hidden="true" />
          <span className={styles.blockedBandText}>
            Dia inteiro bloqueado na agenda do médico.
            {fullDayBlock?.reason ? (
              <span className={styles.blockedReason}> · {fullDayBlock.reason}</span>
            ) : null}
          </span>
          {releaseButton(fullDayBlock, "o dia inteiro")}
          {fullDayRun && fullDayRun.blocks.length > 1 && onReleaseRun ? (
            <button
              type="button"
              className={styles.releaseButton}
              aria-label={`Liberar o período de ${formatRunDates(fullDayRun).replace("–", " a ")}`}
              disabled={releasingBlock}
              onClick={() => onReleaseRun(fullDayRun)}
            >
              <CalendarCheck size={16} aria-hidden="true" />
              Liberar {formatRunDates(fullDayRun)}
            </button>
          ) : null}
        </div>
      ) : null}

      {rows.length ? (
        <ul className={styles.timeline}>
          {rows.map((row) => {
            if (row.kind === "appointment") {
              const { appointment } = row;
              return (
                <li
                  key={row.key}
                  className={clsx(styles.timelineRow, toneClass[row.tone])}
                >
                  <span className={clsx(styles.rowTime, styles.rowTimeBooked)}>
                    {row.start}
                  </span>
                  <div className={styles.appointmentStack}>
                    {canOpenConsultation &&
                    canOpenClinicalAppointment(appointment.status) ? (
                      <button
                        type="button"
                        onClick={() => navigate(`/app/consultas/${appointment.id}`)}
                        aria-label={`Abrir consulta de ${appointment.patientName}`}
                        className={clsx(
                          styles.appointmentCard,
                          row.durationMinutes >= 60 && styles.long,
                        )}
                      >
                        <AppointmentCardContent row={row} timeZone={timeZone} />
                      </button>
                    ) : (
                      <div
                        className={clsx(
                          styles.appointmentCard,
                          styles.appointmentCardStatic,
                          row.durationMinutes >= 60 && styles.long,
                        )}
                      >
                        <AppointmentCardContent row={row} timeZone={timeZone} />
                      </div>
                    )}
                    {canManagePatientAction &&
                    appointment.status === "AwaitingPatientAction" ? (
                      <button
                        type="button"
                        className={styles.patientActionButton}
                        aria-label={`Confirmar ação de ${appointment.patientName}`}
                        onClick={() => onManagePatientAction?.(appointment)}
                      >
                        <ShieldCheck size={17} aria-hidden="true" />
                        Confirmar com token
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            }

            if (row.kind === "hidden") {
              return (
                <li key={row.key} className={styles.timelineRow}>
                  <span className={styles.rowTime}>{row.start}</span>
                  <div className={styles.busyBand}>
                    Ocupado ·{" "}
                    {appointmentTypeLabels[row.type].toLocaleLowerCase("pt-BR")}{" "}
                    (fora do filtro)
                  </div>
                </li>
              );
            }

            if (row.kind === "blocked") {
              const block = blockFor(row.start, row.end);
              return (
                <li key={row.key} className={styles.timelineRow}>
                  <span className={styles.rowTime}>{row.start}</span>
                  <div className={styles.blockedBand}>
                    <CalendarOff size={16} aria-hidden="true" />
                    <span className={styles.blockedBandText}>
                      Bloqueado · {row.start} – {row.end}
                      {block?.reason ? (
                        <span className={styles.blockedReason}> · {block.reason}</span>
                      ) : null}
                    </span>
                    {releaseButton(block, `das ${row.start} às ${row.end}`)}
                  </div>
                </li>
              );
            }

            if (row.kind === "break") {
              return (
                <li key={row.key} className={styles.timelineRow}>
                  <span className={styles.rowTime}>{row.start}</span>
                  <div className={styles.breakBand}>
                    Intervalo · {row.start} – {row.end}
                  </div>
                </li>
              );
            }

            return (
              <li key={row.key} className={styles.timelineRow}>
                <span className={styles.rowTime}>{row.start}</span>
                <button
                  type="button"
                  className={styles.freeSlot}
                  aria-label={`${row.start}, disponível — agendar`}
                  onClick={() => onSelectFreeSlot(row.slot)}
                >
                  <Plus size={16} aria-hidden="true" />
                  Disponível — agendar
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {hasAppointments || dayBlocked ? null : (
        <p className={styles.emptyMessage} role="status">
          {emptyMessage}
        </p>
      )}
    </section>
  );
}

function AppointmentCardContent({
  row,
  timeZone,
}: {
  row: Extract<TimelineRow, { kind: "appointment" }>;
  timeZone: string;
}) {
  const { appointment } = row;
  const teleconsultation = appointment.type === "Teleconsultation";
  const StatusIcon = appointmentStatusVisual(
    appointment.status,
    hasConfirmedAttendance(appointment),
  ).icon;

  return (
    <>
      <span className={styles.appointmentAvatar} aria-hidden="true">
        {getInitials(appointment.patientName)}
      </span>
      <span className={styles.appointmentIdentity}>
        <span className={styles.appointmentName}>{appointment.patientName}</span>
        <span className={styles.appointmentMeta}>
          {appointment.notes?.trim() ? `${appointment.notes.trim()} · ` : ""}
          {row.durationMinutes} min
        </span>
        {appointment.actualStartUtc ? (
          <span className={styles.appointmentActualTime}>
            {appointment.actualEndUtc
              ? `Atendimento efetivo · ${formatInTimeZone(
                  appointment.actualStartUtc,
                  timeZone,
                  "HH:mm",
                )}–${formatInTimeZone(
                  appointment.actualEndUtc,
                  timeZone,
                  "HH:mm",
                )} · ${Math.max(
                  0,
                  Math.round(
                    (Date.parse(appointment.actualEndUtc) -
                      Date.parse(appointment.actualStartUtc)) /
                      60_000,
                  ),
                )} min`
              : `Início efetivo · ${formatInTimeZone(
                  appointment.actualStartUtc,
                  timeZone,
                  "HH:mm",
                )}`}
          </span>
        ) : null}
      </span>
      <span className={styles.typeBadge}>
        {teleconsultation ? <Video size={15} aria-hidden="true" /> : null}
        {appointmentTypeLabels[appointment.type]}
      </span>
      <span className={styles.statusLabel}>
        <StatusIcon size={13} aria-hidden="true" />
        {appointmentStatusLabel(appointment)}
      </span>
    </>
  );
}
