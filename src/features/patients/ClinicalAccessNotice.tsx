import { LockKeyhole, RefreshCw } from "lucide-react";
import { Button } from "../../components/Button";
import { ClinicalAccessEmailAction } from "../patient-actions/ClinicalAccessEmailAction";
import styles from "./ClinicalAccessNotice.module.css";

/**
 * Recusa vista pela secretaria ou enfermagem nas receitas: elas dependem da autorização que o
 * paciente deu ao médico emissor, e não têm o que pedir ao paciente em nome próprio.
 */
export function IssuedPrescriptionsUnavailableNotice({ onRetry }: { onRetry?: () => void }) {
  return (
    <section
      className={styles.notice}
      role="status"
      aria-labelledby="issued-prescriptions-unavailable-title"
    >
      <span className={styles.icon} aria-hidden="true">
        <LockKeyhole size={22} />
      </span>

      <div className={styles.copy}>
        <h2 id="issued-prescriptions-unavailable-title">Receitas indisponíveis</h2>
        <p>
          Nenhum médico desta clínica tem a autorização ativa deste paciente. As receitas
          voltam a aparecer aqui quando o paciente autorizar o médico que as emitiu.
        </p>
      </div>

      {onRetry ? (
        <div className={styles.controls}>
          <Button type="button" variant="ghost" onClick={onRetry}>
            <RefreshCw size={16} aria-hidden="true" />
            Verificar novamente
          </Button>
        </div>
      ) : null}
    </section>
  );
}

export function ClinicalAccessNotice({
  patientId,
  onRetry,
}: {
  patientId: string;
  onRetry?: () => void;
}) {
  return (
    <section
      className={styles.notice}
      role="status"
      aria-labelledby="clinical-access-title"
    >
      <span className={styles.icon} aria-hidden="true">
        <LockKeyhole size={22} />
      </span>

      <div className={styles.copy}>
        <h2 id="clinical-access-title">Acesso clínico pendente</h2>
        <p>
          Os dados clínicos ficam disponíveis para o médico quando o paciente
          concluir a autorização. O cadastro e a agenda continuam visíveis.
        </p>
      </div>

      <div className={styles.controls}>
        <ClinicalAccessEmailAction patientId={patientId} />
        {onRetry ? (
          <Button type="button" variant="ghost" onClick={onRetry}>
            <RefreshCw size={16} aria-hidden="true" />
            Verificar novamente
          </Button>
        ) : null}
      </div>
    </section>
  );
}
