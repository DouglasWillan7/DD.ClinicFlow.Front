import type { ReactNode } from "react";
import type { ClinicMember } from "../../api/types";
import { roleLabels } from "../../auth/roles";
import overview from "../../components/RecordOverview.module.css";
import {
  DataRow,
  DoctorAvailabilitySummary,
  DoctorPlansSummary,
} from "../clinic/DoctorSummaryCards";
import { hasDoctorSections, memberProfilePath } from "./memberProfilePaths";
import { parsePracticeAreas } from "./practiceAreas";
import { statusLabels } from "./teamLabels";

const missing = "—";

/**
 * Visão geral do perfil de um integrante, no molde da visão geral do paciente: os dados do
 * vínculo numa coluna estreita e, à direita, o que pertence ao vínculo de médico. É só leitura;
 * a edição fica em "Editar vínculo" e nas abas Disponibilidade e Convênios.
 */
export function MemberOverview({
  member,
  timeZone,
  invitation,
  lifecycle,
}: {
  member: ClinicMember;
  timeZone: string;
  /** Quadro do convite do vínculo pendente (estado, reenviar e cancelar). */
  invitation?: ReactNode;
  /** Cartão "Situação do vínculo", com suspender, ativar ou reativar. */
  lifecycle: ReactNode;
}) {
  const profile = member.doctorProfile;
  const registration = [
    [profile?.professionalAuthority, profile?.professionalRegistrationNumber]
      .filter(Boolean)
      .join(" "),
    profile?.professionalRegistrationRegion,
  ]
    .filter(Boolean)
    .join(" · ");
  const practiceAreas = parsePracticeAreas(profile?.practiceAreas ?? "");

  return (
    <div className={overview.workspace}>
      <aside className={overview.contextColumn} aria-label="Contexto do integrante">
        <section className={overview.panel} aria-labelledby="member-clinic-data-title">
          <h2 id="member-clinic-data-title">Dados nesta clínica</h2>
          <dl className={overview.data}>
            <DataRow label="E-mail">{member.email || missing}</DataRow>
            <DataRow label="Telefone">{member.phone || missing}</DataRow>
            <DataRow label="Papel">{roleLabels[member.role]}</DataRow>
            <DataRow label="Administração">{member.isAdmin ? "Sim" : "Não"}</DataRow>
            <DataRow label="Situação">{statusLabels[member.status]}</DataRow>
          </dl>
        </section>
      </aside>

      <div className={overview.mainColumn}>
        {invitation}

        {hasDoctorSections(member) ? (
          <>
            <section className={overview.card} aria-labelledby="member-doctor-profile-title">
              <h2 id="member-doctor-profile-title">Perfil médico nesta clínica</h2>
              <dl className={overview.data}>
                <DataRow label="Registro">{registration || missing}</DataRow>
                <DataRow label="Especialidade">{profile?.specialty || missing}</DataRow>
                <DataRow label="RQE">{profile?.rqe || missing}</DataRow>
                <DataRow label="Áreas de atuação">
                  {practiceAreas.length > 0 ? practiceAreas.join(", ") : missing}
                </DataRow>
                <DataRow label="Duração padrão da consulta">
                  {profile?.defaultAppointmentDurationMinutes
                    ? `${profile.defaultAppointmentDurationMinutes} min`
                    : missing}
                </DataRow>
              </dl>
            </section>

            <div className={overview.pair}>
              <DoctorAvailabilitySummary
                doctorUserId={member.userId}
                timeZone={timeZone}
                to={memberProfilePath(member.userClinicId, "availability")}
              />
              <DoctorPlansSummary
                clinicId={member.clinicId}
                userClinicId={member.userClinicId}
                to={memberProfilePath(member.userClinicId, "plans")}
              />
            </div>
          </>
        ) : null}

        {lifecycle}
      </div>
    </div>
  );
}
