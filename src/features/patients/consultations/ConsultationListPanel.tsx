import clsx from "clsx";
import {
  Bookmark,
  CalendarPlus,
  ClipboardList,
  MapPinCheck,
  MessageSquareText,
  PenLine,
  Sparkles,
} from "lucide-react";
import type { PatientConsultation } from "../../../api/types";
import { Button } from "../../../components/Button";
import { EmptyState, ErrorBlock, LoadingBlock } from "../../../components/Feedback";
import { appointmentTypeLabels } from "../../appointments/appointmentLabels";
import { AppointmentStatusBadge } from "../../appointments/AppointmentStatusBadge";
import { formatDateTimeInZone } from "../../clinic/clinicTimeZone";
import {
  type ConsultationFilter,
  consultationDayParts,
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

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * O que ficou registrado, para escolher o atendimento certo sem abrir um por um. Antes de
 * acontecer, a única coisa a dizer é se o paciente já chegou.
 */
function RegistryMarks({ item, timeZone }: { item: PatientConsultation; timeZone: string }) {
  if (item.status === "Confirmed" && item.checkInAtUtc) {
    return (
      <span className={styles.marks}>
        <span>
          <MapPinCheck size={13} aria-hidden="true" />
          Chegou às {formatDateTimeInZone(item.checkInAtUtc, timeZone, { timeStyle: "short" })}
        </span>
      </span>
    );
  }
  if (item.status !== "Completed" && item.status !== "InProgress") return null;
  const hasAny =
    item.hasTranscript || item.hasManualRecord || item.savedPointsCount > 0 || item.notesCount > 0;
  if (!hasAny) return null;
  return (
    <span className={styles.marks}>
      {item.hasTranscript ? (
        <span>
          <Sparkles size={13} aria-hidden="true" />
          Transcrição
        </span>
      ) : null}
      {item.hasManualRecord ? (
        <span>
          <PenLine size={13} aria-hidden="true" />
          Evolução
        </span>
      ) : null}
      {item.savedPointsCount > 0 ? (
        <span>
          <Bookmark size={13} aria-hidden="true" />
          {plural(item.savedPointsCount, "ponto", "pontos")}
        </span>
      ) : null}
      {item.notesCount > 0 ? (
        <span>
          <MessageSquareText size={13} aria-hidden="true" />
          {plural(item.notesCount, "nota", "notas")}
        </span>
      ) : null}
    </span>
  );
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
    const date = consultationDayParts(item.startUtc, timeZone);
    return (
      <li key={item.appointmentId}>
        <button
          type="button"
          className={clsx(styles.row, selected && styles.rowSelected)}
          aria-pressed={selected}
          onClick={() => onSelect(item.appointmentId)}
        >
          <span className={clsx(styles.day, date.isToday && styles.today)} aria-hidden="true">
            <strong>{date.day}</strong>
            <span>{date.label}</span>
          </span>
          <span className={styles.copy}>
            <span className={styles.top}>
              <strong>
                {/* O bloco ao lado mostra a data para quem vê; aqui ela vai inteira para o leitor de tela. */}
                <span className="srOnly">{consultationWhenLabel(item.startUtc, timeZone)} · </span>
                <span aria-hidden="true">
                  {formatDateTimeInZone(item.startUtc, timeZone, { timeStyle: "short" })} ·{" "}
                </span>
                {appointmentTypeLabels[item.type]}
              </strong>
              <AppointmentStatusBadge status={item.status} className={styles.badge} />
            </span>
            <span className={styles.meta}>
              {item.doctorName}
              {item.isOwn ? " (você)" : ""}
            </span>
            <RegistryMarks item={item} timeZone={timeZone} />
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
