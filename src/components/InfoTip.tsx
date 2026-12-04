import { Info } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./InfoTip.module.css";

/**
 * Explicação que não precisa ocupar a tela: um ícone de informação ao lado do título ou do
 * rótulo, com o texto num balão que abre no mouse e no foco (o toque no celular foca o ícone).
 *
 * O balão se ancora no primeiro ancestral posicionado, não no ícone: quem usa põe
 * `position: relative` no bloco do título ou do campo, e o balão nunca passa da largura dele.
 *
 * `focusable={false}` é para a dica de um campo: o controle já aponta para o balão com
 * `aria-describedby` e o balão abre quando o campo recebe foco, sem criar outra parada de Tab.
 */
export function InfoTip({
  id,
  label,
  children,
  focusable = true,
}: {
  /** Id do balão, para `aria-describedby`. */
  id: string;
  /** Nome acessível do ícone, como "Sobre Identificação". */
  label: string;
  children: ReactNode;
  focusable?: boolean;
}) {
  return (
    <span className={styles.tip}>
      {focusable ? (
        <button type="button" className={styles.trigger} aria-label={label} aria-describedby={id}>
          <Info size={16} aria-hidden="true" />
        </button>
      ) : (
        <span className={styles.trigger}>
          <Info size={16} aria-hidden="true" />
        </span>
      )}
      <span id={id} role="tooltip" className={styles.bubble} data-info-bubble>
        {children}
      </span>
    </span>
  );
}
