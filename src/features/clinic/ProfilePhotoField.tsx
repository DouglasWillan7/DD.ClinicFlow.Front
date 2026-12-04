import { useQueryClient } from "@tanstack/react-query";
import type { CurrentUser } from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";
import { PhotoField } from "../../components/PhotoField";
import { blobToDataUrl } from "../../components/photoImage";
import { ownPhotoPath, photoQueryKey, uploadPhoto, usePhoto } from "../../components/usePhoto";
import { getInitials } from "../appointments/appointmentLabels";
import { currentUserKey } from "./profileQueries";

/**
 * Foto de quem está logado. É da pessoa, como o nome: vale em todas as clínicas em que ela
 * atua, e só ela troca. É gravada na hora, à parte de "Salvar conta".
 */
export function ProfilePhotoField({
  profile,
  layout,
}: {
  profile: CurrentUser;
  /** "row" quando a seção tem poucos campos: ver PhotoField. */
  layout?: "column" | "row";
}) {
  const { request, session } = useAuth();
  const queryClient = useQueryClient();
  const photoUrl = usePhoto(ownPhotoPath, profile.photoUpdatedAtUtc);

  function publish(next: string | null) {
    queryClient.setQueryData<CurrentUser>(currentUserKey, (current) =>
      current ? { ...current, photoUpdatedAtUtc: next } : current,
    );
    // A lista de Equipe mostra a mesma foto no perfil do integrante.
    if (session?.clinicId) {
      void queryClient.invalidateQueries({ queryKey: ["clinic", session.clinicId, "memberships"] });
    }
  }

  return (
    <PhotoField
      title="Sua foto"
      hint="Aparece para a equipe em todas as clínicas em que você atua. É salva na hora."
      name={profile.name}
      initials={getInitials(profile.name)}
      photoUrl={photoUrl}
      layout={layout}
      removeDescription="Sua foto deixa de aparecer para a equipe e voltam as iniciais. Você pode enviar outra depois."
      onSave={async (photo) => {
        const saved = await uploadPhoto(request, ownPhotoPath, photo);
        queryClient.setQueryData(photoQueryKey(ownPhotoPath, saved), await blobToDataUrl(photo));
        publish(saved);
      }}
      onRemove={async () => {
        await request<void>(ownPhotoPath, { method: "DELETE" });
        publish(null);
      }}
    />
  );
}
