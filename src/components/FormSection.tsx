import type { ReactNode } from "react";
import { InfoTip } from "./InfoTip";
import styles from "./FormSection.module.css";

/**
 * Formulário em seções, o padrão dos cadastros e das edições de paciente, integrante e Meu
 * perfil: cartões por assunto (`FormSection`) e, onde não há resumo ao lado, a barra de ações
 * presa ao pé da tela (`FormActions`). Campos lado a lado usam `.grid` e `.wide` de
 * FormSection.module.css. O título da tela é o h1 da linha de contexto.
 */

/**
 * Cartão de uma seção: marcador (ícone do assunto) e título, com os campos abaixo. O título
 * nomeia a seção para leitores de tela (`{id}-heading`).
 *
 * `info` é a explicação da seção num balão ao lado do título, para não ocupar a tela de quem
 * já conhece o formulário. `description` fica visível: é para quando o texto é o conteúdo da
 * seção (uma confirmação, um aviso), não uma ajuda.
 */
export function FormSection({
  id,
  marker,
  title,
  info,
  description,
  children,
}: {
  id: string;
  marker: ReactNode;
  title: string;
  info?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
}) {
  const headingId = `${id}-heading`;
  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <div className={styles.sectionHeading}>
        <span className={styles.marker} aria-hidden="true">
          {marker}
        </span>
        <div>
          <div className={styles.titleRow}>
            <h3 id={headingId}>{title}</h3>
            {info ? (
              <InfoTip id={`${id}-info`} label={`Sobre ${title}`}>
                {info}
              </InfoTip>
            ) : null}
          </div>
          {description ? <p>{description}</p> : null}
        </div>
      </div>
      {children}
    </section>
  );
}

/** Ações do formulário, presas ao pé da tela enquanto o formulário rola. */
export function FormActions({ children }: { children: ReactNode }) {
  return <footer className={styles.actions}>{children}</footer>;
}
