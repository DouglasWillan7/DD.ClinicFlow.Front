import clsx from "clsx";
import type { ReactNode } from "react";
import styles from "./SegmentedControl.module.css";

/**
 * Alternador de duas ou três vistas da mesma informação (Tabela e Gráfico, Laudos e Comparativo).
 * Para filtrar uma lista use `FilterChips`.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  /** Nome acessível do grupo, por exemplo "Formato de visualização". */
  label: string;
  options: readonly { value: T; label: ReactNode }[];
  value: T;
  onChange(value: T): void;
}) {
  return (
    <div className={styles.segmented} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={clsx(styles.segment, value === option.value && styles.on)}
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
