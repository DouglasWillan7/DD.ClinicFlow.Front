import clsx from "clsx";
import type { ReactNode } from "react";
import { ContextBar, type BackTarget, type ContextCrumb } from "./ContextBar";
import styles from "./ProfileHeader.module.css";

/**
 * Cabeçalho dos perfis de quem é da equipe (o integrante em Equipe e Meu perfil), no
 * padrão do cabeçalho do paciente: trilha, cartão com a identidade e, quando há, as abas
 * dentro do cartão. O h1 da tela é o nome, no cartão; sem abas o cartão termina nela.
 */
export function ProfileHeader({
  crumbs,
  back,
  initials,
  name,
  metadata,
  badges,
  navigation,
}: {
  crumbs: ContextCrumb[];
  /** Voltar das telas filhas; com `to` passa pelo aviso de alterações não salvas. */
  back?: BackTarget;
  initials: string;
  name: string;
  /** Linha discreta abaixo do nome, como "e-mail · telefone". */
  metadata?: string;
  /** Selos de papel e situação (StatusBadge). */
  badges?: ReactNode;
  /** Barra de abas (SettingsTabs). */
  navigation?: ReactNode;
}) {
  return (
    <header className={styles.header}>
      <ContextBar back={back} crumbs={crumbs} />

      <div className={clsx(styles.card, !navigation && styles.withoutTabs)}>
        <div className={styles.identityRow}>
          <span className={styles.avatar} aria-hidden="true">
            {initials}
          </span>

          <div className={styles.identityCopy}>
            <h1>{name}</h1>
            {metadata ? <p>{metadata}</p> : null}
            {badges ? <div className={styles.badges}>{badges}</div> : null}
          </div>
        </div>

        {navigation ? <div className={styles.navigation}>{navigation}</div> : null}
      </div>
    </header>
  );
}
