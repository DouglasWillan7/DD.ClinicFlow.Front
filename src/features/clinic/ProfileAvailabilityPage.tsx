import { timeZoneLabel, useClinicTimeZone } from "./clinicTimeZone";
import { DoctorAbsencesPanel } from "./DoctorAbsencesPanel";
import { DoctorSchedulePanel } from "./DoctorSchedulePanel";
import { NoDoctorPracticeNote, ProfileSettingsFrame } from "./ProfileSettingsFrame";

/**
 * Aba "Disponibilidade" de Meu perfil: o médico cuida da própria semana padrão e das
 * ausências (férias, congressos) sem ir a outra área. A semana tem salvar próprio porque
 * conta e horários são gravados por rotas diferentes; cada ausência grava na hora.
 */
export function ProfileAvailabilityPage() {
  const timeZone = useClinicTimeZone();

  return (
    <ProfileSettingsFrame section="availability">
      {(profile) =>
        profile.role === "Doctor" ? (
          <>
            <DoctorSchedulePanel
              doctorId={profile.userId}
              title="Disponibilidade de atendimento"
              description={`Sua semana padrão nesta clínica, no fuso de ${timeZoneLabel(timeZone)}.`}
            />
            <DoctorAbsencesPanel doctorId={profile.userId} own />
          </>
        ) : (
          <NoDoctorPracticeNote />
        )
      }
    </ProfileSettingsFrame>
  );
}
