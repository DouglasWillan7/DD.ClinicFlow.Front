import { ShieldCheck, Stethoscope, UserRoundPen } from "lucide-react";
import type { ReactNode } from "react";
import type { CurrentUser } from "../../api/types";
import { useAuth } from "../../auth/AuthProvider";
import { actsAsDoctor } from "../../auth/permissions";
import { roleIcons, roleLabels } from "../../auth/roles";
import { ButtonLink } from "../../components/ButtonLink";
import type { ContextCrumb } from "../../components/ContextBar";
import { ErrorBlock, LoadingBlock } from "../../components/Feedback";
import { FormSection } from "../../components/FormSection";
import { ProfileHeader } from "../../components/ProfileHeader";
import { StatusBadge } from "../../components/StatusBadge";
import { ownPhotoPath, usePhoto } from "../../components/usePhoto";
import { getInitials } from "../appointments/appointmentLabels";
import { useCurrentUser } from "./profileQueries";
import {
  profileAvailabilityPath,
  profileEditPath,
  profilePlansPath,
  profileSettingsPath,
} from "./profileSettingsPaths";
import styles from "./ProfileSettings.module.css";
import { SettingsTabs } from "./SettingsTabs";

export type ProfileSection = "overview" | "availability" | "plans";

const sectionLabels: Record<ProfileSection, string> = {
  overview: "Visão geral",
  availability: "Disponibilidade",
  plans: "Convênios",
};

const doctorTabs = [
  { to: profileSettingsPath, label: sectionLabels.overview },
  { to: profileAvailabilityPath, label: sectionLabels.availability },
  { to: profilePlansPath, label: sectionLabels.plans },
];

/**
 * Moldura comum às abas de Meu perfil, com o mesmo cabeçalho do paciente e do integrante em
 * Equipe: trilha, cartão com a identidade, "Editar perfil" à direita e as abas dentro dele.
 * O cabeçalho é o mesmo em todas as abas para a tela não mudar de tamanho ao trocar.
 *
 * Papel e abas saem da sessão, que já está na mão, para o cabeçalho não aparecer depois
 * do carregamento; nome e contatos passam a vir do perfil quando ele chega. Quem não
 * atende como médico só tem a visão geral, então fica sem barra.
 */
export function ProfileSettingsFrame({
  section,
  children,
}: {
  section: ProfileSection;
  children: (profile: CurrentUser) => ReactNode;
}) {
  const { session } = useAuth();
  const profile = useCurrentUser();
  const isDoctor = actsAsDoctor(session);
  const photoUrl = usePhoto(ownPhotoPath, profile.data?.photoUpdatedAtUtc);
  const name = profile.data?.name ?? session?.name ?? "Meu perfil";
  const contacts = [
    profile.data?.email ?? session?.email,
    profile.data?.phone ?? session?.phone,
  ]
    .filter(Boolean)
    .join(" · ");
  const clinicName = session?.clinicName ?? "Clínica atual";
  const crumbs: ContextCrumb[] = isDoctor
    ? [
        { label: clinicName },
        { label: "Meu perfil", to: profileSettingsPath },
        { label: sectionLabels[section] },
      ]
    : [{ label: clinicName }, { label: "Meu perfil" }];
  const role = session?.clinicRole;

  return (
    <div className={styles.page}>
      <ProfileHeader
        crumbs={crumbs}
        initials={getInitials(name)}
        photoUrl={photoUrl}
        name={name}
        metadata={contacts}
        actionsLabel="Ações do perfil"
        actions={
          <ButtonLink variant="secondary" to={profileEditPath}>
            <UserRoundPen size={17} aria-hidden="true" />
            Editar perfil
          </ButtonLink>
        }
        badges={
          role ? (
            <>
              <StatusBadge tone="neutral" icon={roleIcons[role]}>
                {roleLabels[role]}
              </StatusBadge>
              {session?.isAdmin ? (
                <StatusBadge tone="info" icon={ShieldCheck}>
                  Administração
                </StatusBadge>
              ) : null}
            </>
          ) : undefined
        }
        navigation={
          isDoctor ? <SettingsTabs label="Seções do perfil" tabs={doctorTabs} /> : undefined
        }
      />
      {profile.isLoading ? (
        <LoadingBlock label="Carregando seu perfil…" />
      ) : profile.isError ? (
        <ErrorBlock
          message="Não foi possível carregar seu perfil."
          retry={() => void profile.refetch()}
        />
      ) : profile.data ? (
        children(profile.data)
      ) : null}
    </div>
  );
}

/** Aviso das abas de médico para um perfil que não atende como médico. */
export function NoDoctorPracticeNote() {
  return (
    <FormSection
      id="profile-no-practice"
      marker={<Stethoscope />}
      title="Perfil médico"
      description="Este perfil não possui atuação médica. As informações de CRM e agenda aparecem quando a função Médico é adicionada pela administração."
    />
  );
}
