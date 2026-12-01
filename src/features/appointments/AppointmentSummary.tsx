import { useEffect, useRef } from "react";
import type { HealthcarePlan } from "../../api/types";
import { appointmentTypeLabels, formatDateOnlyLong } from "./appointmentLabels";
import {
  canConfirm,
  type NewAppointmentSelection,
} from "./newAppointmentState";
import styles from "./NewAppointmentPage.module.css";

export interface AppointmentSummaryProps {
  selection: NewAppointmentSelection;
  pending: boolean;
  error: string | null;
  healthcarePlans?: HealthcarePlan[];
  /** Consulta rápida: data e horário vêm sozinhos, então não são cobrados de quem agenda. */
  automaticSlot?: boolean;
  onConfirm(): void;
}

function joinList(items: string[]) {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`;
}

/**
 * Resumo em uma linha, junto do Confirmar, numa barra presa ao pé da janela. Mostra só o
 * que já foi escolhido e diz o que falta, em vez de listar campos vazios.
 */
export function AppointmentSummary({
  selection,
  pending,
  error,
  healthcarePlans = [],
  automaticSlot = false,
  onConfirm,
}: AppointmentSummaryProps) {
  const submissionLocked = useRef(false);
  const previousPending = useRef(pending);
  const selectionKey = JSON.stringify([
    selection.patient?.id,
    selection.doctor?.userId,
    selection.type,
    selection.date,
    selection.slot?.startUtc,
    selection.healthcarePlanId,
  ]);
  const previousSelectionKey = useRef(selectionKey);
  const complete = canConfirm(selection);

  useEffect(() => {
    if (
      (previousPending.current && !pending) ||
      previousSelectionKey.current !== selectionKey ||
      error
    ) {
      submissionLocked.current = false;
    }
    previousPending.current = pending;
    previousSelectionKey.current = selectionKey;
  }, [error, pending, selectionKey]);

  function confirm() {
    if (!complete || pending || submissionLocked.current) return;
    submissionLocked.current = true;
    onConfirm();
  }

  const durationMinutes = selection.slot
    ? Math.max(
        0,
        Math.round(
          (Date.parse(selection.slot.endUtc) -
            Date.parse(selection.slot.startUtc)) /
            60_000,
        ),
      )
    : null;
  const planName = selection.healthcarePlanId
    ? healthcarePlans.find((plan) => plan.id === selection.healthcarePlanId)
        ?.name ?? null
    : "Particular";

  const items: Array<{ label: string; value: string; strong?: boolean }> = [];
  if (selection.patient) {
    items.push({ label: "Paciente", value: selection.patient.name, strong: true });
  }
  if (selection.doctor) {
    items.push({
      label: "Médico",
      value: selection.doctor.displayName,
      strong: true,
    });
  }
  if (selection.type) {
    items.push({ label: "Tipo", value: appointmentTypeLabels[selection.type] });
  }
  // O plano é relativo ao médico: antes dele não há o que resumir.
  if (selection.doctor && planName) {
    items.push({ label: "Plano", value: planName });
  }
  if (selection.date) {
    items.push({
      label: "Data",
      value: formatDateOnlyLong(selection.date),
      strong: true,
    });
  }
  if (selection.slot) {
    items.push({ label: "Horário", value: selection.slot.label, strong: true });
    items.push({ label: "Duração", value: `${durationMinutes} min` });
  }

  const missing = [
    selection.patient ? null : "o paciente",
    selection.doctor ? null : "o médico",
    selection.type ? null : "o tipo",
    automaticSlot || selection.date ? null : "a data",
    automaticSlot || selection.slot ? null : "o horário",
  ].filter((item): item is string => item !== null);

  return (
    <section
      className={styles.confirmBar}
      aria-labelledby="appointment-summary-title"
      aria-busy={pending}
    >
      <h2 id="appointment-summary-title" className="srOnly">
        Resumo
      </h2>

      <div className={styles.summaryBody}>
        {items.length ? (
          <dl className={styles.summaryLine}>
            {items.map((item) => (
              <div
                key={item.label}
                className={
                  item.strong
                    ? `${styles.summaryItem} ${styles.summaryStrong}`
                    : styles.summaryItem
                }
              >
                <dt className="srOnly">{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}

        {missing.length ? (
          <p className={styles.summaryMissing}>
            Falta escolher {joinList(missing)}.
          </p>
        ) : null}

        {pending ? (
          <p className={styles.pendingMessage} role="status" aria-live="polite">
            Criando consulta…
          </p>
        ) : null}
        {error ? (
          <p className={styles.confirmError} role="alert">
            {error}
          </p>
        ) : null}
      </div>

      <button
        type="button"
        className={styles.confirmButton}
        disabled={!complete || pending}
        aria-busy={pending}
        onClick={confirm}
      >
        Confirmar agendamento
      </button>
    </section>
  );
}
