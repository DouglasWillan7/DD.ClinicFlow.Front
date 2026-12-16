import { LockKeyhole, RefreshCw } from "lucide-react";
import { Button } from "../../components/Button";
import styles from "./ClinicalAccessNotice.module.css";

/**
 * Recusa vista pela secretaria ou enfermagem nas receitas: a equipe lê as que foram emitidas por
 * médicos que seguem ativos na clínica.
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
          As receitas só aparecem aqui enquanto o paciente é desta clínica e o médico que as
          emitiu segue ativo nela.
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

/**
 * Recusa vista pelo médico. O acesso vem do vínculo do paciente com a clínica e do vínculo ativo
 * do médico: se um dos dois mudou com a tela aberta, não há o que pedir ao paciente.
 */
export function ClinicalAccessNotice({ onRetry }: { onRetry?: () => void }) {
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
        <h2 id="clinical-access-title">Dados clínicos indisponíveis</h2>
        <p>
          O médico acessa os dados clínicos dos pacientes da clínica em que está atuando. Confira
          se esta é a clínica certa ou se o paciente já está cadastrado nela.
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
