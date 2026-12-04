import clsx from "clsx";
import type { ReactNode } from "react";
import { ContextBar, type BackTarget, type ContextCrumb } from "./ContextBar";
import { PhotoAvatar } from "./PhotoAvatar";
import styles from "./ProfileHeader.module.css";

/**
 * Cabeçalho das páginas individuais (o paciente, o integrante em Equipe e Meu perfil): trilha,
 * cartão com a identidade, a ação da página à direita e, quando há, as abas dentro do cartão.
 * O h1 da tela é o nome, no cartão; sem abas o cartão termina nela.
 */
export function ProfileHeader({
  crumbs,
  back,
  initials,
  photoUrl = null,
  name,
  metadata,
  badges,
  actions,
  actionsLabel,
  navigation,
}: {
  crumbs: ContextCrumb[];
  /** Voltar das telas filhas; com `to` passa pelo aviso de alterações não salvas. */
  back?: BackTarget;
  initials: string;
  /** Foto da pessoa; sem ela ficam só as iniciais. */
  photoUrl?: string | null;
  name: string;
  /** Linha discreta abaixo do nome, como "e-mail · telefone". */
  metadata?: string;
  /** Selos de papel e situação (StatusBadge). */
  badges?: ReactNode;
  /** Ação da página, à direita do nome ("Editar cadastro", "Editar vínculo"). */
  actions?: ReactNode;
  /** Nome acessível do grupo de ações. */
  actionsLabel?: string;
  /** Barra de abas (SettingsTabs). */
  navigation?: ReactNode;
}) {
  return (
    <header className={styles.header}>
      <ContextBar back={back} crumbs={crumbs} />

      <div className={clsx(styles.card, !navigation && styles.withoutTabs)}>
        <div className={styles.identityRow}>
          <PhotoAvatar
            className={styles.avatar}
            initials={initials}
            name={name}
            photoUrl={photoUrl}
          />

          <div className={styles.identityCopy}>
            <h1>{name}</h1>
            {metadata ? <p>{metadata}</p> : null}
            {badges ? <div className={styles.badges}>{badges}</div> : null}
          </div>

          {actions ? (
            <div className={styles.actions} aria-label={actionsLabel}>
              {actions}
            </div>
          ) : null}
        </div>

        {navigation ? <div className={styles.navigation}>{navigation}</div> : null}
      </div>
    </header>
  );
}
