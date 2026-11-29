import clsx from "clsx";
import { CalendarPlus, ClipboardList, Stethoscope, Video } from "lucide-react";
import type { PatientConsultation } from "../../../api/types";
import { Button } from "../../../components/Button";
import { EmptyState, ErrorBlock, LoadingBlock } from "../../../components/Feedback";
import { appointmentTypeLabels } from "../../appointments/appointmentLabels";
import { AppointmentStatusBadge } from "../../appointments/AppointmentStatusBadge";
import {
  type ConsultationFilter,
  consultationFilters,
  consultationWhenLabel,
  countConsultationsByFilter,
  groupConsultations,
  matchesConsultationFilter,
} from "./consultationQueries";
import styles from "./ConsultationListPanel.module.css";

export interface ConsultationListPanelProps {
  items: PatientConsultation[];
  filter: ConsultationFilter;
  selectedId: string | null;
  isLoading: boolean;
  error: Error | null;
  /** Fuso da clínica; os horários vêm em UTC. */
  timeZone: string;
  canSchedule: boolean;
  onFilterChange(filter: ConsultationFilter): void;
  onSelect(appointmentId: string): void;
  onSchedule(): void;
  onRetry(): void;
}

function countLabel(count: number) {
  if (count === 0) return "Nenhum atendimento";
  return `${count} ${count === 1 ? "atendimento" : "atendimentos"}`;
}

export function ConsultationListPanel({
  items,
  filter,
  selectedId,
  isLoading,
  error,
  timeZone,
  canSchedule,
  onFilterChange,
  onSelect,
  onSchedule,
  onRetry,
}: ConsultationListPanelProps) {
  const counts = countConsultationsByFilter(items);
  const { open, past } = groupConsultations(
    items.filter((item) => matchesConsultationFilter(item, filter)),
  );

  function row(item: PatientConsultation) {
    const selected = item.appointmentId === selectedId;
    const TypeIcon = item.type === "Teleconsultation" ? Video : Stethoscope;
    return (
      <li key={item.appointmentId}>
        <button
          type="button"
          className={clsx(styles.row, selected && styles.rowSelected)}
          aria-pressed={selected}
          onClick={() => onSelect(item.appointmentId)}
        >
          <span className={styles.icon} aria-hidden="true">
            <TypeIcon size={18} />
          </span>
          <span className={styles.copy}>
            <strong>{consultationWhenLabel(item.startUtc, timeZone)}</strong>
            <span className={styles.meta}>
              {appointmentTypeLabels[item.type]} · {item.doctorName}
            </span>
            <AppointmentStatusBadge status={item.status} className={styles.badge} />
          </span>
        </button>
      </li>
    );
  }

  return (
    <section className={styles.panel} aria-labelledby="consultation-list-title">
      <header className={styles.header}>
        <div className={styles.heading}>
          <h2 id="consultation-list-title">Atendimentos</h2>
          {!isLoading && !(error && items.length === 0) ? <p>{countLabel(items.length)}</p> : null}
        </div>
        {canSchedule ? (
          <Button type="button" onClick={onSchedule}>
            <CalendarPlus size={17} aria-hidden="true" />
            Agendar
          </Button>
        ) : null}
      </header>

      {isLoading && items.length === 0 ? (
        <LoadingBlock label="Carregando atendimentos…" />
      ) : error && items.length === 0 ? (
        <ErrorBlock message="Não foi possível carregar os atendimentos." retry={onRetry} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Nenhum atendimento ainda"
          description="As consultas desta paciente com você aparecem aqui, junto dos atendimentos já realizados por outros médicos da clínica."
        />
      ) : (
        <>
          {error ? <ErrorBlock message="Não foi possível atualizar a lista." retry={onRetry} /> : null}
          <div className={styles.chips} role="group" aria-label="Filtrar atendimentos">
            {consultationFilters.map((option) => (
              <button
                key={option.key}
                type="button"
                className={styles.chip}
                aria-pressed={option.key === filter}
                onClick={() => onFilterChange(option.key)}
              >
                {option.label} <span className={styles.chipCount}>{counts[option.key]}</span>
              </button>
            ))}
          </div>

          {open.length === 0 && past.length === 0 ? (
            <p className={styles.filterEmpty}>Nenhum atendimento neste filtro.</p>
          ) : null}
          {open.length ? (
            <div className={styles.group}>
              <h3 id="consultations-open" className={styles.groupTitle}>Em aberto</h3>
              <ul className={styles.rows} aria-labelledby="consultations-open">{open.map(row)}</ul>
            </div>
          ) : null}
          {past.length ? (
            <div className={styles.group}>
              <h3 id="consultations-past" className={styles.groupTitle}>Anteriores</h3>
              <ul className={styles.rows} aria-labelledby="consultations-past">{past.map(row)}</ul>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
