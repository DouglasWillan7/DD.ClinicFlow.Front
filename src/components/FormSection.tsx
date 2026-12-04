import type { ReactNode } from "react";
import styles from "./FormSection.module.css";

/**
 * Formulário em seções, o padrão do vínculo em Equipe e da conta em Meu perfil: um título
 * de painel (`FormIntro`), cartões por assunto (`FormSection`) e a barra de ações presa ao
 * pé da tela (`FormActions`). Campos lado a lado usam `.grid` e `.wide` de
 * FormSection.module.css.
 */
export function FormIntro({
  title,
  children,
}: {
  /** Sem título quando a linha de contexto da tela já o traz como h1. */
  title?: string;
  children?: ReactNode;
}) {
  return (
    <header className={styles.heading}>
      <div>
        {title ? <h2>{title}</h2> : null}
        {children ? <p>{children}</p> : null}
      </div>
    </header>
  );
}

/**
 * Cartão de uma seção: marcador (número da etapa ou ícone), título e explicação, com os
 * campos abaixo. O título nomeia a seção para leitores de tela (`{id}-heading`).
 */
export function FormSection({
  id,
  marker,
  title,
  description,
  children,
}: {
  id: string;
  marker: ReactNode;
  title: string;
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
          <h3 id={headingId}>{title}</h3>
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
