import { KeyRound, ShieldCheck, UserRoundPen } from "lucide-react";
import type { ClinicMember } from "../../api/types";
import { roleIcons, roleLabels } from "../../auth/roles";
import { ButtonLink } from "../../components/ButtonLink";
import type { ContextCrumb } from "../../components/ContextBar";
import { ProfileHeader } from "../../components/ProfileHeader";
import { StatusBadge } from "../../components/StatusBadge";
import { SettingsTabs } from "../clinic/SettingsTabs";
import {
  hasDoctorSections,
  memberProfilePath,
  memberProfileSectionLabels,
  teamPath,
  type MemberProfileSection,
} from "./memberProfilePaths";
import { useMemberPhoto } from "./memberPhoto";
import {
  memberInitials,
  memberName,
  statusBadges,
  statusLabels,
} from "./teamLabels";

const doctorSections: MemberProfileSection[] = ["overview", "availability", "plans"];

/**
 * Cabeçalho do perfil de um integrante em Equipe, o mesmo do paciente: trilha, cartão com a
 * identidade, "Editar vínculo" à direita e, para médico, as abas Visão geral, Disponibilidade
 * e Convênios. Quem não é médico só tem a visão geral, então fica sem barra de abas.
 */
export function MemberProfileHeader({
  member,
  section,
}: {
  member: ClinicMember;
  section: MemberProfileSection;
}) {
  const name = memberName(member);
  const photoUrl = useMemberPhoto(member);
  const withTabs = hasDoctorSections(member);
  const crumbs: ContextCrumb[] = withTabs
    ? [
        { label: "Equipe", to: teamPath },
        { label: name, to: memberProfilePath(member.userClinicId), truncate: true },
        { label: memberProfileSectionLabels[section] },
      ]
    : [
        { label: "Equipe", to: teamPath },
        { label: name, truncate: true },
      ];
  const status = statusBadges[member.status];

  return (
    <ProfileHeader
      // O voltar é um link: passa pelo aviso de alterações não salvas.
      back={{ label: "Voltar para a equipe", to: teamPath }}
      crumbs={crumbs}
      initials={memberInitials(member)}
      photoUrl={photoUrl}
      name={name}
      metadata={[member.email, member.phone].filter(Boolean).join(" · ")}
      actionsLabel="Ações do integrante"
      actions={
        <ButtonLink
          variant="secondary"
          to={memberProfilePath(member.userClinicId, "membership")}
        >
          <UserRoundPen size={17} aria-hidden="true" />
          Editar vínculo
        </ButtonLink>
      }
      badges={
        <>
          <StatusBadge tone="neutral" icon={roleIcons[member.role]}>
            {roleLabels[member.role]}
          </StatusBadge>
          {member.isAdmin ? (
            <StatusBadge tone="info" icon={ShieldCheck}>
              Administração
            </StatusBadge>
          ) : null}
          {member.isOwner ? (
            <StatusBadge tone="neutral" icon={KeyRound}>
              Proprietária
            </StatusBadge>
          ) : null}
          <StatusBadge tone={status.tone} icon={status.icon}>
            {statusLabels[member.status]}
          </StatusBadge>
        </>
      }
      navigation={
        withTabs ? (
          <SettingsTabs
            label="Seções do perfil"
            tabs={doctorSections.map((item) => ({
              to: memberProfilePath(member.userClinicId, item),
              label: memberProfileSectionLabels[item],
            }))}
          />
        ) : undefined
      }
    />
  );
}
