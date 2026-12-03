import type { ClinicMember } from "../../api/types";
import { memberPhotoPath, usePhoto } from "../../components/usePhoto";

/** Foto de um integrante: a mesma no cabeçalho do perfil e na identificação do vínculo. */
export function useMemberPhoto(member: ClinicMember) {
  return usePhoto(memberPhotoPath(member.clinicId, member.userClinicId), member.photoUpdatedAtUtc);
}
