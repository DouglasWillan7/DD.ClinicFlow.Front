import { FileUp } from "lucide-react";
import { Button } from "../../../components/Button";
import { SegmentedControl } from "../../../components/SegmentedControl";
import styles from "./ExamsPanelHeader.module.css";

export type ExamsView = "laudos" | "comparativo";

const views: readonly { value: ExamsView; label: string }[] = [
  { value: "laudos", label: "Laudos" },
  { value: "comparativo", label: "Comparativo" },
];

/**
 * Cabeçalho da aba Exames, igual nas duas vistas: os laudos um a um e o comparativo entre
 * coletas. Sem `onViewChange` o alternador não aparece.
 */
export function ExamsPanelHeader({
  titleId,
  meta,
  view,
  onViewChange,
  canAttachDocument,
  onAttach,
}: {
  titleId: string;
  /** Linha discreta abaixo do título: a contagem do que a vista mostra. */
  meta: string;
  view: ExamsView;
  onViewChange?: (view: ExamsView) => void;
  canAttachDocument: boolean;
  onAttach(): void;
}) {
  return (
    <header className={styles.header}>
      <div className={styles.heading}>
        <h2 id={titleId}>Exames</h2>
        <p>{meta}</p>
      </div>
      {onViewChange ? (
        <SegmentedControl
          label="O que mostrar dos exames"
          options={views}
          value={view}
          onChange={onViewChange}
        />
      ) : null}
      {canAttachDocument ? (
        <Button type="button" onClick={onAttach}>
          <FileUp size={17} aria-hidden="true" />
          Anexar laudo
        </Button>
      ) : null}
    </header>
  );
}
