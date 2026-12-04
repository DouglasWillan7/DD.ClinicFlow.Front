import type { ClinicMember } from "../../api/types";
import { PhotoAvatar } from "../../components/PhotoAvatar";
import formStyles from "./ClinicMemberForm.module.css";
import { useMemberPhoto } from "./memberPhoto";
import { memberInitials, memberName } from "./teamLabels";

/**
 * A foto da pessoa no cartão de resumo da edição do vínculo; sem foto ficam as iniciais. O
 * formulário não tem bloco de foto: ela é da pessoa, como o nome e o documento, e quem a troca
 * é a própria pessoa em Meu perfil.
 */
export function MemberSummaryAvatar({ member }: { member: ClinicMember }) {
  const photoUrl = useMemberPhoto(member);
  return (
    <PhotoAvatar
      className={formStyles.summaryAvatar}
      initials={memberInitials(member)}
      name={memberName(member)}
      photoUrl={photoUrl}
      zoomable={false}
    />
  );
}
