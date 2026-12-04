import clsx from "clsx";
import { useState } from "react";
import { Dialog } from "./Dialog";
import styles from "./PhotoAvatar.module.css";

/** A foto em tamanho maior, para conferir o rosto. */
export function PhotoZoomDialog({
  name,
  photoUrl,
  onClose,
}: {
  name: string;
  photoUrl: string;
  onClose(): void;
}) {
  return (
    <Dialog size="sm" title={name} onClose={onClose}>
      <img className={styles.zoomImage} src={photoUrl} alt={`Foto de ${name}`} />
    </Dialog>
  );
}

/**
 * Círculo de identificação de uma pessoa: a foto quando existe, senão só as iniciais.
 * `className` traz o tamanho e as cores do círculo de quem usa (cabeçalho, barra superior).
 */
export function PhotoAvatar({
  className,
  initials,
  name,
  photoUrl,
  zoomable = true,
}: {
  className?: string;
  initials: string;
  name: string;
  photoUrl: string | null;
  /** `false` quando o círculo já está dentro de um botão (barra superior). */
  zoomable?: boolean;
}) {
  const [zoomed, setZoomed] = useState(false);

  if (!photoUrl) {
    return (
      <span className={className} aria-hidden="true">
        {initials}
      </span>
    );
  }

  if (!zoomable) {
    return (
      <span className={clsx(className, styles.photo)} aria-hidden="true">
        <img src={photoUrl} alt="" />
      </span>
    );
  }

  return (
    <>
      <button
        type="button"
        className={clsx(className, styles.photo, styles.zoomable)}
        aria-label={`Ampliar a foto de ${name}`}
        onClick={() => setZoomed(true)}
      >
        <img src={photoUrl} alt="" />
      </button>
      {zoomed ? (
        <PhotoZoomDialog name={name} photoUrl={photoUrl} onClose={() => setZoomed(false)} />
      ) : null}
    </>
  );
}
