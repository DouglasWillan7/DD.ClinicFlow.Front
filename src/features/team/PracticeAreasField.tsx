import clsx from "clsx";
import { X } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "../../components/Button";
import { SelectField } from "../../components/Field";
import {
  parsePracticeAreas,
  remainingPracticeAreas,
  serializePracticeAreas,
} from "./practiceAreas";
import styles from "./PracticeAreasField.module.css";

interface PracticeAreasFieldProps {
  /** Texto gravado no vínculo: as áreas unidas por vírgula. */
  value: string;
  onChange: (value: string) => void;
  error?: string;
  className?: string;
}

/**
 * Áreas de atuação escolhidas na lista do CFM, uma de cada vez. A escolha só entra com
 * "Adicionar" ou ao sair do select: entrar a cada mudança adicionaria uma área por seta do
 * teclado no Windows, onde o select fechado troca de valor sem abrir a lista.
 */
export function PracticeAreasField({ value, onChange, error, className }: PracticeAreasFieldProps) {
  const areas = parsePracticeAreas(value);
  const [pending, setPending] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const selectRef = useRef<HTMLSelectElement>(null);
  const errorId = "member-practice-areas-error";

  function add() {
    if (!pending) return;
    onChange(serializePracticeAreas([...areas, pending]));
    setAnnouncement(`${pending} adicionada.`);
    setPending("");
  }

  function remove(area: string) {
    onChange(serializePracticeAreas(areas.filter((item) => item !== area)));
    setAnnouncement(`${area} removida.`);
    // O botão some com o item: o foco volta ao select em vez de cair no início da página.
    selectRef.current?.focus();
  }

  return (
    <div className={clsx(styles.practiceAreas, className)}>
      <div className={styles.addRow}>
        <SelectField
          ref={selectRef}
          id="member-practice-areas"
          label="Áreas de atuação"
          value={pending}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => setPending(event.target.value)}
          onBlur={add}
        >
          <option value="">Escolher na lista do CFM</option>
          {remainingPracticeAreas(areas).map((area) => (
            <option key={area} value={area}>{area}</option>
          ))}
        </SelectField>
        <Button type="button" variant="secondary" disabled={!pending} onClick={add}>
          Adicionar
        </Button>
      </div>

      {areas.length ? (
        <ul className={styles.list} aria-label="Áreas de atuação escolhidas">
          {areas.map((area) => (
            <li className={styles.area} key={area}>
              <span>{area}</span>
              <button
                type="button"
                className={styles.remove}
                aria-label={`Remover ${area}`}
                onClick={() => remove(area)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.empty}>Nenhuma área de atuação escolhida.</p>
      )}

      {error ? (
        <small id={errorId} className={styles.error}>
          {error}
        </small>
      ) : null}
      <p className="srOnly" role="status">
        {announcement}
      </p>
    </div>
  );
}
