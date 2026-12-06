import clsx from "clsx";
import { Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import {
  describeDelta,
  deltaTone,
  formatMetricValue,
  formatSignedDelta,
  type AssessmentMetric,
  type AssessmentRow,
} from "./assessmentMetrics";
import { formatDateOnly } from "./patientFormatters";
import styles from "./PatientAssessmentsPage.module.css";

export function AssessmentsTable({
  rows,
  metrics,
  note,
  patientName,
  onRemove,
  removing,
}: {
  rows: AssessmentRow[];
  /** Colunas, na ordem da lista de parâmetros do médico. */
  metrics: AssessmentMetric[];
  /** Explicação das cores da variação e avisos sobre parâmetros fora da lista. */
  note: ReactNode;
  patientName: string;
  onRemove(assessmentId: string): void;
  removing: boolean;
}) {
  return (
    <>
      <div className={styles.tableScroll}>
        <table className={styles.table}>
          <caption className="srOnly">
            Avaliações físicas de {patientName}, da mais recente para a mais antiga.
            Cada valor traz a variação em relação à avaliação anterior.
          </caption>
          <thead>
            <tr>
              <th scope="col">Data</th>
              {metrics.map((metric) => (
                <th key={metric.id} scope="col" className={styles.numericHead}>
                  <span className={styles.metricName}>{metric.label}</span>
                  <span className={styles.metricUnit}>{metric.unit}</span>
                </th>
              ))}
              <th scope="col">
                <span className="srOnly">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.assessment.id}>
                <th scope="row">
                  <span className={styles.rowDate}>
                    {formatDateOnly(row.assessment.assessedOn)}
                  </span>
                  <span className={styles.rowNumber}>Avaliação {row.number}</span>
                </th>

                {metrics.map((metric) => {
                  const cell = row.cells[metric.id] ?? { value: null, delta: null };
                  const tone = cell.delta === null ? null : deltaTone(metric, cell.delta);
                  return (
                    <td key={metric.id} className={styles.numeric}>
                      <span className={styles.cellValue}>
                        {formatMetricValue(cell.value, metric.decimals)}
                      </span>
                      {cell.delta !== null && tone ? (
                        <span className={clsx(styles.delta, styles[tone])}>
                          {formatSignedDelta(cell.delta, metric.decimals)}
                          <span className="srOnly"> {describeDelta(tone)}</span>
                        </span>
                      ) : null}
                    </td>
                  );
                })}

                <td>
                  <button
                    type="button"
                    className={styles.removeButton}
                    onClick={() => onRemove(row.assessment.id)}
                    disabled={removing}
                    aria-label={`Remover avaliação de ${formatDateOnly(row.assessment.assessedOn)}`}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {note}
    </>
  );
}
