import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "../../../components/Button";
import styles from "./ExamPager.module.css";

/**
 * Barra do exame aberto. O exame ocupa a tela inteira, então é daqui que se volta para a tabela ou
 * se passa para o exame vizinho, na ordem em que a tabela os mostra.
 */
export function ExamPager({
  position,
  onBack,
  onPrevious,
  onNext,
}: {
  /** `null` quando o exame aberto não está na lista carregada (link direto ou filtro). */
  position: { index: number; total: number | null } | null;
  onBack(): void;
  onPrevious?: () => void;
  onNext?: () => void;
}) {
  return (
    <nav className={styles.pager} aria-label="Navegação entre exames">
      <Button type="button" variant="ghost" onClick={onBack}>
        <ArrowLeft size={16} aria-hidden="true" />
        Voltar aos exames
      </Button>
      {position ? (
        <div className={styles.steps}>
          {/* Sem o total quando ainda há páginas por carregar: "5 de 30" seria falso. */}
          <p>
            {position.total === null
              ? `Exame ${position.index + 1}`
              : `Exame ${position.index + 1} de ${position.total}`}
          </p>
          <button
            type="button"
            className={styles.step}
            aria-label="Exame anterior"
            title="Exame anterior"
            disabled={!onPrevious}
            onClick={onPrevious}
          >
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.step}
            aria-label="Próximo exame"
            title="Próximo exame"
            disabled={!onNext}
            onClick={onNext}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </nav>
  );
}
