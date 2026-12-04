import type { CurrentUser } from "../../api/types";
import { useArrivalNotice } from "../../app/arrivalNotice";
import { useAuth } from "../../auth/AuthProvider";
import { roleLabels } from "../../auth/roles";
import { SuccessNote } from "../../components/Feedback";
import overview from "../../components/RecordOverview.module.css";
import { useClinicTimeZone } from "./clinicTimeZone";
import {
  DataRow,
  DoctorAvailabilitySummary,
  DoctorPlansSummary,
} from "./DoctorSummaryCards";
import { ProfileSettingsFrame } from "./ProfileSettingsFrame";
import { profileAvailabilityPath, profilePlansPath } from "./profileSettingsPaths";

const missing = "—";

/**
 * Visão geral de Meu perfil, a entrada da tela, no molde da visão geral do paciente e do
 * integrante em Equipe: os dados do vínculo numa coluna estreita e, à direita, o que
 * pertence à atuação médica. É só leitura; a edição fica em "Editar perfil" e nas abas
 * Disponibilidade e Convênios.
 */
export function ProfileSettingsPage() {
  return (
    <ProfileSettingsFrame section="overview">
      {(profile) => <ProfileOverview profile={profile} />}
    </ProfileSettingsFrame>
  );
}

function ProfileOverview({ profile }: { profile: CurrentUser }) {
  const { session } = useAuth();
  const timeZone = useClinicTimeZone();
  const notice = useArrivalNotice();
  const registration = [profile.medicalLicense, profile.medicalLicenseState]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      {notice ? <SuccessNote>{notice}</SuccessNote> : null}

      <div className={overview.workspace}>
        <aside className={overview.contextColumn} aria-label="Contexto do perfil">
          <section className={overview.panel} aria-labelledby="profile-clinic-data-title">
            <h2 id="profile-clinic-data-title">Dados nesta clínica</h2>
            <dl className={overview.data}>
              <DataRow label="E-mail">{profile.email || missing}</DataRow>
              <DataRow label="Telefone">{profile.phone || missing}</DataRow>
              <DataRow label="Papel">{roleLabels[profile.role]}</DataRow>
              <DataRow label="Administração">{profile.isAdmin ? "Sim" : "Não"}</DataRow>
            </dl>
          </section>
        </aside>

        <div className={overview.mainColumn}>
          {profile.role === "Doctor" ? (
            <>
              <section className={overview.card} aria-labelledby="profile-doctor-title">
                <h2 id="profile-doctor-title">Perfil médico nesta clínica</h2>
                <dl className={overview.data}>
                  <DataRow label="Registro">{registration || missing}</DataRow>
                  <DataRow label="Especialidade">{profile.specialty || missing}</DataRow>
                  <DataRow label="RQE">{profile.rqe || missing}</DataRow>
                </dl>
              </section>

              <div className={overview.pair}>
                <DoctorAvailabilitySummary
                  doctorUserId={profile.userId}
                  timeZone={timeZone}
                  to={profileAvailabilityPath}
                />
                <DoctorPlansSummary
                  clinicId={session?.clinicId ?? ""}
                  userClinicId={session?.userClinicId ?? ""}
                  to={profilePlansPath}
                />
              </div>
            </>
          ) : (
            <section className={overview.card} aria-labelledby="profile-no-practice-title">
              <h2 id="profile-no-practice-title">Perfil médico</h2>
              <p className={overview.note}>
                Este perfil não possui atuação médica. As informações de CRM e agenda aparecem
                quando a função Médico é adicionada pela administração.
              </p>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
