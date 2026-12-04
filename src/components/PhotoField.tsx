import clsx from "clsx";
import { Camera, Trash2, Upload } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { ApiError } from "../api/client";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { InlineError, SuccessNote } from "./Feedback";
import { InfoTip } from "./InfoTip";
import { PhotoAvatar } from "./PhotoAvatar";
import { PhotoDialog, type PhotoOrigin } from "./PhotoDialog";
import styles from "./PhotoField.module.css";

/**
 * Foto de identificação num formulário. Sem foto aparecem só as iniciais. A foto é gravada por
 * `onSave` assim que a pessoa confirma na janela, à parte dos outros campos; sem `onSave` o
 * bloco é só de leitura.
 */
export function PhotoField({
  title,
  hint,
  name,
  initials,
  photoUrl,
  dialogTitle,
  savedMessage = "Foto atualizada.",
  removeDescription,
  layout = "column",
  onSave,
  onRemove,
}: {
  title: string;
  hint: ReactNode;
  /** Nome da pessoa, para os rótulos lidos por leitor de tela. */
  name: string;
  initials: string;
  photoUrl: string | null;
  dialogTitle?: string;
  savedMessage?: string;
  /** Texto da confirmação de remoção; sem ele a foto sai direto (foto ainda não gravada). */
  removeDescription?: string;
  /**
   * "column" (padrão): coluna ao lado dos campos. "row": faixa horizontal acima deles, para
   * a seção que tem poucos campos e deixaria um vazio ao lado da coluna.
   */
  layout?: "column" | "row";
  onSave?(photo: Blob): Promise<void>;
  onRemove?(): Promise<void>;
}) {
  const infoId = useId();
  const [origin, setOrigin] = useState<PhotoOrigin | null>(null);
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function open(next: PhotoOrigin) {
    setNotice(null);
    setOrigin(next);
  }

  async function save(photo: Blob) {
    await onSave?.(photo);
    setOrigin(null);
    setNotice(savedMessage);
  }

  async function remove() {
    setRemoving(true);
    setRemoveError(null);
    try {
      await onRemove?.();
      setConfirmingRemoval(false);
      setNotice("Foto removida.");
    } catch (error) {
      setRemoveError(
        error instanceof ApiError ? error.message : "Não foi possível remover a foto. Tente de novo.",
      );
    } finally {
      setRemoving(false);
    }
  }

  function requestRemoval() {
    setNotice(null);
    setRemoveError(null);
    if (removeDescription) setConfirmingRemoval(true);
    else void remove();
  }

  return (
    <div className={clsx(styles.field, layout === "row" && styles.row)}>
      <PhotoAvatar className={styles.preview} initials={initials} name={name} photoUrl={photoUrl} />
      <div className={styles.copy}>
        {/* A explicação da foto fica num balão ao lado do título, para não ocupar o formulário. */}
        <div className={styles.titleRow}>
          <strong>{title}</strong>
          <InfoTip id={infoId} label={`Sobre ${title}`}>
            {hint}
          </InfoTip>
        </div>
        {onSave ? (
          <div className={styles.actions}>
            <Button type="button" variant="secondary" onClick={() => open("camera")}>
              <Camera size={17} aria-hidden="true" />
              Tirar foto
            </Button>
            <Button type="button" variant="secondary" onClick={() => open("file")}>
              <Upload size={17} aria-hidden="true" />
              Enviar arquivo
            </Button>
            {photoUrl && onRemove ? (
              <Button type="button" variant="ghost" disabled={removing} onClick={requestRemoval}>
                <Trash2 size={17} aria-hidden="true" />
                Remover
              </Button>
            ) : null}
          </div>
        ) : null}
        {notice ? (
          <div className={styles.notice}>
            <SuccessNote>{notice}</SuccessNote>
          </div>
        ) : null}
        {removeError && !confirmingRemoval ? <InlineError>{removeError}</InlineError> : null}
      </div>

      {origin ? (
        <PhotoDialog
          title={dialogTitle ?? title}
          initialOrigin={origin}
          onClose={() => setOrigin(null)}
          onConfirm={save}
        />
      ) : null}

      {confirmingRemoval ? (
        <Dialog
          size="sm"
          role="alertdialog"
          tone="danger"
          icon={<Trash2 size={22} />}
          title="Remover a foto?"
          description={removeDescription}
          dismissible={!removing}
          onClose={() => setConfirmingRemoval(false)}
          footer={
            <>
              <Button
                type="button"
                variant="secondary"
                disabled={removing}
                onClick={() => setConfirmingRemoval(false)}
              >
                Cancelar
              </Button>
              <Button type="button" variant="danger" loading={removing} onClick={() => void remove()}>
                Remover foto
              </Button>
            </>
          }
        >
          {removeError ? <InlineError>{removeError}</InlineError> : null}
        </Dialog>
      ) : null}
    </div>
  );
}
