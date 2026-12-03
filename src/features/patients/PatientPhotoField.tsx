import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { PatientDemographic } from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";
import { PhotoField } from "../../components/PhotoField";
import { blobToDataUrl } from "../../components/photoImage";
import {
  patientPhotoPath,
  photoQueryKey,
  uploadPhoto,
  usePhoto,
} from "../../components/usePhoto";
import { getInitials } from "../appointments/appointmentLabels";

/**
 * Foto do paciente na edição do cadastro. É gravada na hora, à parte de "Salvar alterações":
 * o salvamento do formulário substitui o cadastro inteiro e não conhece a foto.
 */
export function PatientPhotoField({
  patient,
}: {
  patient: Pick<PatientDemographic, "id" | "name" | "photoUpdatedAtUtc">;
}) {
  const { request } = useAuth();
  const queryClient = useQueryClient();
  const path = patientPhotoPath(patient.id);
  // A versão fica aqui porque a tela de edição lê o cadastro uma vez, ao abrir.
  const [version, setVersion] = useState(patient.photoUpdatedAtUtc ?? null);
  const photoUrl = usePhoto(path, version);

  /** A ficha e as outras telas do paciente leem estas duas consultas. */
  function publish(next: string | null) {
    setVersion(next);
    for (const key of [
      ["patients", patient.id],
      ["patients", patient.id, "registration"],
    ]) {
      queryClient.setQueryData<PatientDemographic>(key, (current) =>
        current ? { ...current, photoUpdatedAtUtc: next } : current,
      );
    }
  }

  return (
    <PhotoField
      divided
      title="Foto do paciente"
      dialogTitle={`Foto de ${patient.name}`}
      hint="Ajuda a equipe a reconhecer o paciente. Faz parte do cadastro e é salva na hora, sem depender de “Salvar alterações”."
      name={patient.name}
      initials={getInitials(patient.name)}
      photoUrl={photoUrl}
      removeDescription={`A foto de ${patient.name} deixa de aparecer no cadastro e voltam as iniciais. Você pode enviar outra depois.`}
      onSave={async (photo) => {
        const saved = await uploadPhoto(request, path, photo);
        // A foto recém-enviada já está na mão: não precisa baixar de volta.
        queryClient.setQueryData(photoQueryKey(path, saved), await blobToDataUrl(photo));
        publish(saved);
      }}
      onRemove={async () => {
        await request<void>(path, { method: "DELETE" });
        publish(null);
      }}
    />
  );
}
