import type { ClinicMember } from "../../api/types";
import { PhotoField } from "../../components/PhotoField";
import { useMemberPhoto } from "./memberPhoto";
import { memberInitials, memberName } from "./teamLabels";

/**
 * A foto na identificação do vínculo, só para ver: ela é da pessoa, como o nome e o documento,
 * e quem troca é a própria pessoa em Meu perfil.
 */
export function MemberPhotoField({ member }: { member: ClinicMember }) {
  const photoUrl = useMemberPhoto(member);
  return (
    <PhotoField
      title="Foto"
      hint={`${
        member.photoUpdatedAtUtc ? "" : "Esta pessoa ainda não enviou uma foto. "
      }A foto é escolhida pela própria pessoa em Meu perfil e é a mesma em todas as clínicas.`}
      name={memberName(member)}
      initials={memberInitials(member)}
      photoUrl={photoUrl}
    />
  );
}
