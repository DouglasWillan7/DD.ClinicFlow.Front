import { useId, useState } from "react";
import type { ExamReferenceContext } from "../../../api/types";
import { Button } from "../../../components/Button";
import {
  examReferenceNoticeKind,
  examReferenceView,
  optionLabel,
  pendingReferenceSentence,
  referenceOptionsToggleLabel,
  type ExamReferenceInput,
} from "./examReferenceView";
import styles from "./ExamReference.module.css";

interface ExamReferenceCellProps {
  resultName: string;
  reference: ExamReferenceInput;
}

/**
 * Referência de um resultado: a faixa aplicada e a quem ela se destina, com as demais faixas do
 * laudo recolhidas. Sem faixa aplicada, diz o motivo em vez de despejar a tabela inteira.
 */
export function ExamReferenceCell({ resultName, reference }: ExamReferenceCellProps) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const view = examReferenceView(reference);
  const toggleLabel = referenceOptionsToggleLabel(view.options.length, expanded);

  return (
    <div className={styles.reference}>
      {view.mainText ? (
        <span className={styles.main}>{view.mainText}</span>
      ) : (
        <span className={view.pendingLabel ? styles.pending : undefined}>
          {view.pendingLabel ?? "Não informada"}
        </span>
      )}
      {view.criterion ? <span className={styles.criterion}>{view.criterion}</span> : null}
      {view.inlineOptions.map((option, index) => {
        const label = optionLabel(option);
        return (
          <span key={`${index}:${option.rangeText}`} className={styles.inline}>
            {label ? `${label}: ` : ""}{option.rangeText}
          </span>
        );
      })}
      {view.options.length > 1 ? (
        <>
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={expanded}
            aria-controls={listId}
            aria-label={`${toggleLabel} de ${resultName}`}
            onClick={() => setExpanded((value) => !value)}
          >
            {toggleLabel}
          </button>
          {expanded ? (
            <div className={styles.ranges} id={listId}>
              {view.groups.map((group, groupIndex) => (
                <div key={`${groupIndex}:${group.title ?? ""}`}>
                  {group.title ? <p className={styles.groupTitle}>{group.title}</p> : null}
                  <ul>
                    {group.options.map((option, index) => (
                      <li key={`${index}:${option.rangeText}`} data-applied={option.applied ? "true" : undefined}>
                        <span>
                          {option.applied ? <span className="srOnly">Faixa aplicada: </span> : null}
                          {option.label ?? (group.title ? "" : "Faixa")}
                        </span>
                        <span>{option.rangeText}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

interface ExamReferenceNoticeProps {
  context: ExamReferenceContext | null | undefined;
  /** Quando ausente, o aviso aparece sem o botão (quem lê não pode corrigir o exame). */
  onApply?: () => void;
  applying?: boolean;
  error?: string | null;
  /**
   * A tela de revisão já lista a divergência em "Pontos para conferir no laudo": lá o aviso só
   * aparece quando há faixa aguardando ou o cadastro já foi aplicado.
   */
  hidePlainMismatch?: boolean;
}

/** Aviso do laudo que diverge do cadastro e a ação de aplicar as faixas pelo cadastro. */
export function ExamReferenceNotice({
  context,
  onApply,
  applying = false,
  error = null,
  hidePlainMismatch = false,
}: ExamReferenceNoticeProps) {
  const kind = examReferenceNoticeKind(context);
  if (!kind || !context) return null;
  if (kind === "mismatch" && hidePlainMismatch) return null;

  return (
    <aside className={styles.notice} data-kind={kind} aria-label="Faixas de referência e cadastro do paciente">
      {kind === "applied" ? (
        <p>
          <strong>Faixas por sexo e idade aplicadas pelo cadastro.</strong>{" "}
          Os dados do paciente no laudo divergem do cadastro.
        </p>
      ) : (
        <p>
          <strong>Os dados do paciente no laudo divergem do cadastro.</strong>
          {kind === "pending" ? ` ${pendingReferenceSentence(context.pendingCount)}` : null}
        </p>
      )}
      {kind === "pending" && onApply ? (
        <Button type="button" variant="secondary" loading={applying} onClick={onApply}>
          Aplicar faixas pelo cadastro
        </Button>
      ) : null}
      {error ? <p className={styles.noticeError} role="alert">{error}</p> : null}
    </aside>
  );
}
