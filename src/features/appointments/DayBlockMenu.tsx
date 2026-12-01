import { CalendarCheck, CalendarOff, CalendarRange, TriangleAlert } from "lucide-react";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import type { DoctorScheduleBlock } from "../../api/types";
import { formatDateOnlyLong } from "./appointmentLabels";
import type { DayBlockMenu as DayBlockMenuModel, DayBlockOption } from "./dayBlockMenuModel";
import type { BlockRun } from "./upcomingBlocksModel";
import styles from "./DayBlockMenu.module.css";

const viewportMargin = 8;

function affectedLabel(count: number) {
  return count === 1
    ? "1 consulta continua marcada"
    : `${count} consultas continuam marcadas`;
}

/**
 * Menu do botão direito num dia do calendário da Agenda: liberar os bloqueios da data (ou o
 * período inteiro) ou bloquear o que ainda está livre, inclusive vários dias. Abre no ponto do clique e fecha ao escolher, com Esc,
 * clicando fora ou rolando a página.
 */
export function DayBlockMenu({
  date,
  anchor,
  menu,
  pending,
  error,
  onBlock,
  onBlockRange,
  onRemove,
  onRemoveRun,
  onClose,
}: {
  /** yyyy-MM-dd */
  date: string;
  /** Ponto do clique, em coordenadas da janela. */
  anchor: { x: number; y: number };
  menu: DayBlockMenuModel;
  pending: boolean;
  error: string | null;
  onBlock(option: DayBlockOption): void;
  /** "Bloquear vários dias…": quem trata abre o popover do dia com a data final. */
  onBlockRange(): void;
  onRemove(block: DoctorScheduleBlock): void;
  /** Libera de uma vez o período a que o dia pertence. */
  onRemoveRun(run: BlockRun): void;
  onClose(): void;
}) {
  const titleId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(anchor);

  // Mantém o menu inteiro na tela: perto da borda ele abre para o outro lado do clique.
  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const { width, height } = element.getBoundingClientRect();
    const x =
      anchor.x + width + viewportMargin > window.innerWidth
        ? Math.max(viewportMargin, anchor.x - width)
        : anchor.x;
    const y =
      anchor.y + height + viewportMargin > window.innerHeight
        ? Math.max(viewportMargin, anchor.y - height)
        : anchor.y;
    setPosition({ x, y });
  }, [anchor.x, anchor.y]);

  useEffect(() => {
    containerRef.current
      ?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')
      ?.focus();
  }, []);

  useEffect(() => {
    function closeOnOutside(event: PointerEvent) {
      if (event.target instanceof Node && containerRef.current?.contains(event.target)) {
        return;
      }
      onClose();
    }
    function closeOnScroll(event: Event) {
      if (event.target instanceof Node && containerRef.current?.contains(event.target)) {
        return;
      }
      onClose();
    }
    document.addEventListener("pointerdown", closeOnOutside);
    window.addEventListener("scroll", closeOnScroll, true);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      window.removeEventListener("scroll", closeOnScroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      onClose();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const items = Array.from(
      containerRef.current?.querySelectorAll<HTMLButtonElement>(
        '[role="menuitem"]:not(:disabled)',
      ) ?? [],
    );
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? items.length - 1
          : event.key === "ArrowDown"
            ? (current + 1) % items.length
            : (current - 1 + items.length) % items.length;
    items[next].focus();
  }

  return createPortal(
    <div
      ref={containerRef}
      className={styles.container}
      style={{ left: position.x, top: position.y }}
      onKeyDown={handleKeyDown}
      onContextMenu={(event) => event.preventDefault()}
    >
      <p id={titleId} className={styles.title}>
        {formatDateOnlyLong(date)}
      </p>
      <div role="menu" aria-labelledby={titleId} className={styles.items}>
        {menu.removals.map((removal) => (
          <button
            key={removal.block.id}
            type="button"
            role="menuitem"
            className={styles.item}
            disabled={pending}
            onClick={() => onRemove(removal.block)}
          >
            <CalendarCheck size={17} aria-hidden="true" />
            <span className={styles.copy}>
              <strong>{removal.label}</strong>
              <small>{removal.hint}</small>
            </span>
          </button>
        ))}
        {menu.runRemoval ? (
          <button
            type="button"
            role="menuitem"
            className={styles.item}
            disabled={pending}
            onClick={() => onRemoveRun(menu.runRemoval!.run)}
          >
            <CalendarCheck size={17} aria-hidden="true" />
            <span className={styles.copy}>
              <strong>{menu.runRemoval.label}</strong>
              <small>{menu.runRemoval.hint}</small>
            </span>
          </button>
        ) : null}
        {menu.removals.length > 0 && (menu.options.length > 0 || menu.canBlockRange) ? (
          <div role="separator" className={styles.separator} />
        ) : null}
        {menu.options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="menuitem"
            className={styles.item}
            disabled={pending}
            onClick={() => onBlock(option)}
          >
            <CalendarOff size={17} aria-hidden="true" />
            <span className={styles.copy}>
              <strong>{option.label}</strong>
              <small>{option.hint}</small>
              {option.affectedAppointments > 0 ? (
                <small className={styles.warning}>
                  <TriangleAlert size={13} aria-hidden="true" />
                  {affectedLabel(option.affectedAppointments)}
                </small>
              ) : null}
            </span>
          </button>
        ))}
        {menu.canBlockRange ? (
          <button
            type="button"
            role="menuitem"
            className={styles.item}
            disabled={pending}
            onClick={onBlockRange}
          >
            <CalendarRange size={17} aria-hidden="true" />
            <span className={styles.copy}>
              <strong>Bloquear vários dias…</strong>
              <small>Escolha a data final</small>
            </span>
          </button>
        ) : null}
      </div>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>,
    document.body,
  );
}
