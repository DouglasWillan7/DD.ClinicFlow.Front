import { CalendarOff } from "lucide-react";
import { useId } from "react";
import type { UpcomingBlockChip } from "./upcomingBlocksModel";
import styles from "./UpcomingBlocks.module.css";

const maxChips = 6;

/** Rodapé do calendário: as próximas ausências do médico, cada uma abrindo o dia na agenda. */
export function UpcomingBlocks({
  chips,
  onOpen,
}: {
  chips: UpcomingBlockChip[];
  onOpen(date: string): void;
}) {
  const titleId = useId();
  if (chips.length === 0) return null;
  const visible = chips.slice(0, maxChips);
  const hidden = chips.length - visible.length;

  return (
    <div className={styles.upcoming}>
      <h3 id={titleId} className={styles.title}>
        Próximas ausências
      </h3>
      <ul className={styles.chips} aria-labelledby={titleId}>
        {visible.map((chip) => (
          <li key={chip.key}>
            <button
              type="button"
              className={styles.chip}
              aria-label={`Abrir ${chip.description}`}
              onClick={() => onOpen(chip.date)}
            >
              <CalendarOff size={14} aria-hidden="true" />
              {chip.label}
            </button>
          </li>
        ))}
        {hidden > 0 ? (
          <li className={styles.more}>
            +{hidden} {hidden === 1 ? "ausência" : "ausências"}
          </li>
        ) : null}
      </ul>
    </div>
  );
}
