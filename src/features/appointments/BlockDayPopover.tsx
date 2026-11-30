import { CalendarOff, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { Appointment } from "../../api/types";
import { BlockDayForm } from "./BlockDayForm";
import styles from "./BlockDayPopover.module.css";

function formatDate(value: string) {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

/**
 * "Bloquear" no cabeçalho da agenda do dia: a ação fica onde o efeito aparece. Abre um popover
 * com o formulário, que fecha ao bloquear, com Esc ou clicando fora.
 */
export function BlockDayPopover({
  doctorId,
  date,
  dayAppointments,
  timeZone,
}: {
  doctorId: string;
  /** yyyy-MM-dd */
  date: string;
  dayAppointments: Appointment[];
  timeZone: string;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const titleId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    containerRef.current
      ?.querySelector<HTMLInputElement>('input[type="radio"]:not(:disabled)')
      ?.focus();

    function closeOnOutside(event: PointerEvent) {
      if (event.target instanceof Node && containerRef.current?.contains(event.target)) {
        return;
      }
      setOpen(false);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    }
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div ref={containerRef} className={styles.anchor}>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        <CalendarOff size={16} aria-hidden="true" />
        Bloquear
        <ChevronDown size={15} className={styles.chevron} aria-hidden="true" />
      </button>

      {open ? (
        <div id={panelId} className={styles.panel} role="dialog" aria-labelledby={titleId}>
          <h2 id={titleId} className={styles.title}>
            Bloquear {formatDate(date)}
          </h2>
          {/* Remonta por data: a escolha de um dia não vaza para outro. */}
          <BlockDayForm
            key={date}
            doctorId={doctorId}
            date={date}
            dayAppointments={dayAppointments}
            timeZone={timeZone}
            onBlocked={() => {
              setOpen(false);
              triggerRef.current?.focus();
            }}
          />
          <p className={styles.hint}>
            Também dá para clicar com o botão direito num dia do calendário.
          </p>
        </div>
      ) : null}
    </div>
  );
}
