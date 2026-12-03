import clsx from "clsx";
import { CircleOff, UserRoundPen } from "lucide-react";
import type { PatientDemographic } from "../../api/types";
import { useNavigate } from "../../app/navigation";
import { ButtonLink } from "../../components/ButtonLink";
import { ContextBar } from "../../components/ContextBar";
import { PhotoAvatar } from "../../components/PhotoAvatar";
import { StatusBadge } from "../../components/StatusBadge";
import { patientPhotoPath, usePhoto } from "../../components/usePhoto";
import { getInitials } from "../appointments/appointmentLabels";
import { getAge } from "./patientFormatters";
import { type PatientSection, PatientSectionNav } from "./PatientSectionNav";
import styles from "./PatientHeader.module.css";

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

  return (
    <header className={styles.header}>
      {/* O h1 da tela é o nome do paciente, no cartão abaixo. */}
      <ContextBar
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
      />

      <div className={clsx(styles.patientCard, staffView && styles.withoutSections)}>
        <div className={styles.identityRow}>
          {/* Sem foto ficam só as iniciais. A troca é feita em "Editar cadastro". */}
          <PhotoAvatar
            className={styles.avatar}
            initials={getInitials(patient.name)}
            name={patient.name}
            photoUrl={photoUrl}
          />

          <div className={styles.identityCopy}>
            <h1>{patient.name}</h1>
            {metadata ? <p>{metadata}</p> : null}
            {patient.isActive ? null : (
              <StatusBadge tone="neutral" icon={CircleOff} className={styles.inactive}>
                Cadastro inativo
              </StatusBadge>
            )}
          </div>

          <div className={styles.actions} aria-label="Ações do paciente">
            <ButtonLink variant="secondary" to={`/app/pacientes/${patient.id}/editar`}>
              <UserRoundPen size={17} aria-hidden="true" />
              Editar cadastro
            </ButtonLink>
          </div>
        </div>

        {staffView ? null : (
          <div className={styles.navigation}>
            <PatientSectionNav
              patientId={patient.id}
              activeSection={activeSection}
            />
          </div>
        )}
      </div>
    </header>
  );
}
