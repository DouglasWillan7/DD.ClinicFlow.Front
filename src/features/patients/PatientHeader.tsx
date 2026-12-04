import { CircleOff, UserRoundPen } from "lucide-react";
import type { PatientDemographic } from "../../api/types";
import { useNavigate } from "../../app/navigation";
import { ButtonLink } from "../../components/ButtonLink";
import { ProfileHeader } from "../../components/ProfileHeader";
import { StatusBadge } from "../../components/StatusBadge";
import { patientPhotoPath, usePhoto } from "../../components/usePhoto";
import { getInitials } from "../appointments/appointmentLabels";
import { getAge } from "./patientFormatters";
import { type PatientSection, PatientSectionNav } from "./PatientSectionNav";

const sectionLabels: Record<PatientSection, string> = {
  overview: "Visão geral",
  consultations: "Atendimentos",
  assessments: "Avaliações físicas",
  exams: "Exames",
  prescriptions: "Receitas",
};

export function PatientHeader({
  patient,
  activeSection,
  staffView = false,
}: {
  patient: PatientDemographic;
  activeSection: PatientSection;
  /**
   * Secretaria e enfermagem: sem as seções do prontuário, que elas não abrem. O destino do
   * paciente para elas é o cadastro. "Editar cadastro" aparece nas duas visões: é a única
   * entrada do médico para corrigir os dados cadastrais.
   */
  staffView?: boolean;
}) {
  const navigate = useNavigate();
  const photoUrl = usePhoto(patientPhotoPath(patient.id), patient.photoUpdatedAtUtc);
  const age = getAge(patient.birthDate);
  const metadata = [
    age === null ? null : `${age} anos`,
    patient.phone.trim() || null,
  ]
    .filter(Boolean)
    .join(" · ");

  // O cabeçalho é o mesmo do perfil do integrante em Equipe. Sem foto ficam só as iniciais;
  // a troca é feita em "Editar cadastro".
  return (
    <ProfileHeader
      back={{
        label: "Voltar para a lista de pacientes",
        onClick: () => navigate("/app/pacientes"),
      }}
      crumbs={[
        { label: "Pacientes", to: "/app/pacientes" },
        {
          label: patient.name,
          to: `/app/pacientes/${patient.id}${staffView ? "/editar" : ""}`,
          truncate: true,
        },
        { label: sectionLabels[activeSection] },
      ]}
      initials={getInitials(patient.name)}
      photoUrl={photoUrl}
      name={patient.name}
      metadata={metadata || undefined}
      badges={
        patient.isActive ? undefined : (
          <StatusBadge tone="neutral" icon={CircleOff}>
            Cadastro inativo
          </StatusBadge>
        )
      }
      actionsLabel="Ações do paciente"
      actions={
        <ButtonLink variant="secondary" to={`/app/pacientes/${patient.id}/editar`}>
          <UserRoundPen size={17} aria-hidden="true" />
          Editar cadastro
        </ButtonLink>
      }
      navigation={
        staffView ? undefined : (
          <PatientSectionNav patientId={patient.id} activeSection={activeSection} />
        )
      }
    />
  );
}
