import { CalendarOff, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { Appointment } from "../../api/types";
import { BlockDayForm } from "./BlockDayForm";
import { formatDateOnly } from "./blockPeriods";
import styles from "./BlockDayPopover.module.css";

/**
 * "Bloquear": o botão e o popover com o formulário, que fecha ao bloquear, com Esc ou clicando
 * fora. Fica no cabeçalho da agenda do dia, onde o efeito aparece, e no cartão de Ausências da
 * aba Disponibilidade; lá não há dia aberto, então a data vira um campo (`onDateChange`).
 */
export function BlockDayPopover({
  doctorId,
  date,
  dayAppointments,
  timeZone,
  minDate,
  onDateChange,
  defaultOpen = false,
  focusUntil = false,
}: {
  doctorId: string;
  /** yyyy-MM-dd */
  date: string;
  /** Consultas do dia já carregadas (Agenda); sem elas o formulário busca as que precisa. */
  dayAppointments?: Appointment[];
  timeZone: string;
  minDate?: string;
  /** Torna a data editável pelo campo "Dia" do formulário. */
  onDateChange?(date: string): void;
  /** Já nasce aberto: é como "Bloquear vários dias…" do menu do calendário chega aqui. */
  defaultOpen?: boolean;
  /** Ao abrir, o foco vai para "Até" em vez da primeira opção. */
  focusUntil?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();
  const titleId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    containerRef.current
      ?.querySelector<HTMLInputElement>(
        focusUntil ? "input[data-block-until]" : 'input[type="radio"]:not(:disabled)',
      )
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
    // O foco inicial é de quando o popover abre; trocar a data depois não o move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
            {date ? `Bloquear ${formatDateOnly(date)}` : "Bloquear"}
          </h2>
          {/* Na Agenda remonta por data: a escolha de um dia não vaza para outro. Com a data
              editável, o formulário é um só e mantém motivo e data final ao trocar o dia. */}
          <BlockDayForm
            key={onDateChange ? "editable" : date}
            doctorId={doctorId}
            date={date}
            dayAppointments={dayAppointments}
            timeZone={timeZone}
            minDate={minDate}
            onDateChange={onDateChange}
            onBlocked={() => {
              setOpen(false);
              triggerRef.current?.focus();
            }}
          />
          {onDateChange ? null : (
            <p className={styles.hint}>
              Também dá para clicar com o botão direito num dia do calendário.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
