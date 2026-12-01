import { format } from "date-fns";
import { CalendarCheck, CalendarOff } from "lucide-react";
import { useId, useState } from "react";
import { ApiError } from "../../api/client";
import { Link } from "../../app/navigation";
import { BlockDayPopover } from "../appointments/BlockDayPopover";
import { firstBlockableDate } from "../appointments/blockPeriods";
import { getDateOnlyInTimeZone } from "../appointments/calendarAvailability";
import {
  summarizeUpcomingBlocks,
  type UpcomingBlockChip,
} from "../appointments/upcomingBlocksModel";
import { useDoctorBlocks } from "../appointments/useDoctorBlocks";
import { useClinicTimeZone } from "./clinicTimeZone";
import styles from "./DoctorAbsencesPanel.module.css";

/**
 * Cartão "Ausências" da aba Disponibilidade (Meu perfil e o perfil do médico em Equipe): o
 * médico planeja férias e congressos junto com a semana padrão, sem procurar o dia no
 * calendário. São os mesmos bloqueios da Agenda, com o mesmo "Bloquear"; aqui a data é um
 * campo, e cada linha resume uma ausência como os chips de "Próximas ausências".
 */
export function DoctorAbsencesPanel({
  doctorId,
  own = false,
}: {
  doctorId: string;
  /** O médico olhando o próprio perfil: o texto fala com ele. */
  own?: boolean;
}) {
  const titleId = useId();
  const timeZone = useClinicTimeZone();
  const { schedule, removeBlock, removeBlockRange } = useDoctorBlocks(doctorId);
  // Até a pessoa escolher, o "Dia" sugere o próximo dia de atendimento ainda livre.
  const [chosenDate, setChosenDate] = useState<string | null>(null);

  // O cartão da semana padrão, logo acima, já mostra o carregamento e a falha da mesma consulta.
  if (!schedule.data) return null;

  const today = getDateOnlyInTimeZone(timeZone, new Date()) ?? format(new Date(), "yyyy-MM-dd");
  const { intervals, blocks } = schedule.data;
  const date = chosenDate ?? firstBlockableDate({ today, intervals, blocks });
  const absences = summarizeUpcomingBlocks(blocks, today);
  const releasing = removeBlock.isPending || removeBlockRange.isPending;
  const releaseError = removeBlock.error ?? removeBlockRange.error;

  /** Libera a linha inteira: um bloqueio, ou todos os dias do período de uma vez. */
  function release(absence: UpcomingBlockChip) {
    removeBlock.reset();
    removeBlockRange.reset();
    const first = absence.blocks[0];
    const last = absence.blocks[absence.blocks.length - 1];
    if (absence.blocks.length > 1) {
      removeBlockRange.mutate({ from: first.date, to: last.date });
    } else {
      removeBlock.mutate(first);
    }
  }

  return (
    <section className={styles.panel} aria-labelledby={titleId}>
      <header className={styles.header}>
        <div className={styles.heading}>
          <h2 id={titleId}>Ausências</h2>
          <p>
            {own
              ? "Dias e períodos em que você não atende nesta clínica."
              : "Dias e períodos em que o médico não atende nesta clínica."}{" "}
            São os mesmos bloqueios da Agenda.
          </p>
        </div>
        <BlockDayPopover
          doctorId={doctorId}
          date={date}
          timeZone={timeZone}
          minDate={today}
          onDateChange={setChosenDate}
        />
      </header>

      <div className={styles.body}>
        {releaseError ? (
          <p className={styles.error} role="alert">
            {releaseError instanceof ApiError
              ? releaseError.message
              : "Não foi possível liberar o bloqueio."}
          </p>
        ) : null}

        {absences.length > 0 ? (
          <ul className={styles.list} aria-label="Próximas ausências">
            {absences.map((absence) => (
              <li key={absence.key} className={styles.row}>
                <CalendarOff size={16} aria-hidden="true" />
                <span className={styles.rowText}>
                  {absence.label}
                  {absence.reason ? (
                    <span className={styles.reason}> · {absence.reason}</span>
                  ) : null}
                </span>
                <Link
                  className={styles.agendaLink}
                  to={`/app/agenda?date=${absence.date}&doctorId=${encodeURIComponent(doctorId)}`}
                  aria-label={`Ver na Agenda: ${absence.description}`}
                >
                  Ver na Agenda
                </Link>
                <button
                  type="button"
                  className={styles.release}
                  aria-label={`Liberar ausência: ${absence.description}`}
                  disabled={releasing}
                  onClick={() => release(absence)}
                >
                  <CalendarCheck size={16} aria-hidden="true" />
                  Liberar
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.empty}>Nenhuma ausência futura.</p>
        )}
      </div>
    </section>
  );
}
