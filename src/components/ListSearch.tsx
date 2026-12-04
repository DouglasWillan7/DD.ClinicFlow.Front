import { Search } from "lucide-react";
import styles from "./RecordList.module.css";

/** Filtro em pílula acima da linha de contexto das listas de registros. */
export function ListSearch({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <form
      className={styles.search}
      role="search"
      onSubmit={(event) => event.preventDefault()}
    >
      <label>
        <span className="srOnly">{label}</span>
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
        />
      </label>
    </form>
  );
}
