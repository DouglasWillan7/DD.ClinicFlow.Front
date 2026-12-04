import type { LucideIcon } from "lucide-react";
import styles from "./RecordList.module.css";

/**
 * Marca secundária ao lado do nome numa linha de lista: só o ícone, com o texto num tooltip.
 *
 * `standalone` torna a marca focável e dá a ela nome acessível próprio; use quando a linha não
 * for um botão único cujo nome já descreve a marca. O tooltip é sempre só visual.
 */
export function RowMark({
  tone,
  icon: Icon,
  label,
  detail,
  standalone = false,
}: {
  tone: "neutral" | "warning" | "info";
  icon: LucideIcon;
  label: string;
  detail: string;
  standalone?: boolean;
}) {
  return (
    <span
      className={styles.mark}
      data-tone={tone}
      {...(standalone
        ? { role: "img", tabIndex: 0, "aria-label": `${label}. ${detail}` }
        : {})}
    >
      <Icon size={14} aria-hidden="true" />
      <span className={styles.markTip} aria-hidden="true">
        <strong>{label}</strong>
        {detail}
      </span>
    </span>
  );
}
