import type { AvailabilitySlot } from "../../api/types";
import styles from "./NewAppointmentPage.module.css";

export interface TimeSlotPickerProps {
  slots: AvailabilitySlot[];
  selectedStartUtc: string | null;
  onChange(slot: AvailabilitySlot): void;
  disabled: boolean;
  /** Dia escolhido, por extenso: entra no título ("Horários de segunda-feira, 10 de agosto"). */
  dateLabel?: string | null;
}

/** Horários livres do dia escolhido; fica ao lado do calendário, no mesmo cartão. */
export function TimeSlotPicker({
  slots,
  selectedStartUtc,
  onChange,
  disabled,
  dateLabel,
}: TimeSlotPickerProps) {
  return (
    <div className={styles.slots} role="group" aria-labelledby="time-slot-title">
      <div className={styles.slotsHead}>
        <h3 id="time-slot-title" className={styles.fieldLabel}>
          {dateLabel ? `Horários de ${dateLabel}` : "Horários disponíveis"}
        </h3>
      </div>

      {slots.length ? (
        <div className={styles.slotGrid}>
          {slots.map((slot) => {
            const selected = slot.startUtc === selectedStartUtc;
            return (
              <button
                key={`${slot.startUtc}-${slot.endUtc}`}
                type="button"
                className={`${styles.faceButton} ${styles.slot}`}
                aria-label={selected ? `${slot.label}, selecionado` : slot.label}
                aria-pressed={selected}
                disabled={disabled}
                onClick={() => onChange(slot)}
              >
                <span className={styles.face}>{slot.label}</span>
                {selected ? <span className="srOnly">Selecionado</span> : null}
              </button>
            );
          })}
        </div>
      ) : (
        <p className={styles.emptyMessage} role="status">
          {disabled
            ? "Selecione um médico e uma data disponível para ver os horários."
            : "Nenhum horário disponível para esta data."}
        </p>
      )}
    </div>
  );
}
