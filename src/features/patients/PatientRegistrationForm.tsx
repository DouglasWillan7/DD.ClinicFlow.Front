import { useState } from "react";
import { PhotoField } from "../../components/PhotoField";
import { blobToDataUrl } from "../../components/photoImage";
import { getInitials } from "../appointments/appointmentLabels";
import { PatientForm } from "./PatientForm.tsx";
import type { PatientFormValue } from "./patientForm";

interface PatientRegistrationFormProps {
  initialValue: PatientFormValue;
  /** `photo` é a foto tirada ou escolhida na identificação, já recortada. */
  onSubmit: (value: PatientFormValue, photo?: Blob) => void;
  onCancel: () => void;
  onResetServerError?: () => void;
  pending: boolean;
  serverError: string | null;
  /**
   * O documento já foi consultado na etapa anterior e não pode mudar aqui: outro
   * documento precisa de outra consulta, que pode encontrar um cadastro existente.
   */
  documentLocked?: boolean;
  onChangeDocument?: () => void;
}

/**
 * Cadastro de um paciente novo: o mesmo formulário em seções de "Editar cadastro", numa página
 * só. A diferença é a foto, que ainda não tem paciente: fica aqui e segue junto com o cadastro.
 */
export function PatientRegistrationForm({
  initialValue,
  onSubmit,
  onCancel,
  onResetServerError,
  pending,
  serverError,
  documentLocked = false,
  onChangeDocument,
}: PatientRegistrationFormProps) {
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null);

  return (
    <PatientForm
      initialValue={initialValue}
      careInfo="Complete o que estiver disponível: os dados podem ser editados depois. Os médicos desta clínica passam a atender e a registrar os dados deste paciente."
      photo={(name) => (
        <PhotoField
          title="Foto do paciente"
          hint="Opcional. Tire na hora ou envie um arquivo; ela é salva junto com o cadastro."
          name={name.trim() || "novo paciente"}
          initials={getInitials(name)}
          photoUrl={photo?.url ?? null}
          savedMessage="Foto pronta. Ela é salva junto com o cadastro."
          onSave={async (blob) => setPhoto({ blob, url: await blobToDataUrl(blob) })}
          onRemove={async () => setPhoto(null)}
        />
      )}
      documentLocked={documentLocked}
      onChangeDocument={onChangeDocument}
      onChange={() => {
        if (serverError) onResetServerError?.();
      }}
      submitLabel="Salvar paciente"
      loadingLabel="Salvando paciente…"
      onSubmit={(value) => (photo ? onSubmit(value, photo.blob) : onSubmit(value))}
      onCancel={onCancel}
      pending={pending}
      serverError={serverError}
    />
  );
}
