import { CalendarPlus, ScrollText } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../api/client";
import type { Patient, PatientDemographic } from "../../api/types";
import { arrivalNotice } from "../../app/arrivalNotice";
import { useNavigate } from "../../app/navigation";
import { useAuth } from "../../auth/AuthProvider";
import { can } from "../../auth/permissions";
import { ButtonLink } from "../../components/ButtonLink";
import { ContextBar } from "../../components/ContextBar";
import { ErrorBlock, LoadingBlock } from "../../components/Feedback";

import { DoctorAccessPanel } from "../patient-actions/DoctorAccessPanel";
// A extensão distingue PatientForm.tsx de patientForm.ts em discos sem diferença de caixa.
import { PatientForm } from "./PatientForm.tsx";
import { formatMedicalRecord, formatPatientDocument } from "./patientFormatters";
import { PatientPhotoField } from "./PatientPhotoField";
import { toPatientPayload, type PatientFormValue } from "./patientForm";
import styles from "./PatientsPage.module.css";

function toPatientFormValue(patient: Patient): PatientFormValue {
  return {
    name: patient.name,
    phone: patient.phone,
    documentCountryCode: patient.documentCountryCode,
    documentType: patient.documentType,
    // A API guarda o CPF sem pontuação; o campo mostra com a máscara e devolve só os dígitos.
    document: formatPatientDocument(
      patient.documentCountryCode,
      patient.documentType,
      patient.document,
    ),
    email: patient.email ?? "",
    bloodType: patient.bloodType,
    sexForClinicalUse: patient.sexForClinicalUse,
    birthDate: patient.birthDate ?? "",
    notes: patient.notes ?? "",
  };
}

export function EditPatientPage({ patientId }: { patientId: string }) {
  const { request, session } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // Quem lê o prontuário chega aqui pela ficha do paciente e volta para ela; para o restante
  // da equipe o cadastro é a tela do paciente, e a volta é a lista.
  const canReadRecord = can(session, "ReadClinicalRecord");
  const returnTo = canReadRecord ? `/app/pacientes/${patientId}` : "/app/pacientes";
  // O PUT substitui o cadastro inteiro, então o formulário precisa partir de todos os campos:
  // GET /patients/:id traz só a projeção operacional (nome, telefone, nascimento) e o que
  // faltasse seria apagado ao salvar. A chave é própria porque ["patients", id] guarda essa
  // projeção para as outras telas.
  const patient = useQuery({
    queryKey: ["patients", patientId, "registration"],
    queryFn: () => request<Patient>(`/patients/${patientId}/registration`),
    refetchOnMount: "always",
  });
  const mutation = useMutation({
    mutationFn: (values: PatientFormValue) =>
      request<PatientDemographic>(`/patients/${patientId}`, {
        method: "PUT",
        body: JSON.stringify(toPatientPayload(values)),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["patients"] });
      // Salvar volta para a tela de onde a edição foi aberta e leva o aviso de sucesso.
      navigate(returnTo, arrivalNotice("Cadastro atualizado."));
    },
  });

  // O formulário lê os valores uma única vez, ao montar. Esperar a resposta desta abertura
  // impede que ele parta do cadastro em cache de antes do último salvamento, o que faria o
  // próximo salvamento desfazer o anterior.
  if (patient.isLoading || !patient.isFetchedAfterMount) {
    return <LoadingBlock label="Carregando o cadastro…" />;
  }

  if (patient.isError || !patient.data) {
    return (
      <ErrorBlock
        message="Não foi possível carregar o cadastro do paciente."
        retry={() => {
          void patient.refetch();
        }}
      />
    );
  }

  const staffOnly = !canReadRecord;
  // A busca de paciente da nova consulta não oferece inativos; o atalho segue a mesma regra.
  const canSchedule = can(session, "ManageSchedule") && patient.data.isActive;
  const canViewPrescriptions = can(session, "ViewIssuedPrescriptions");

  // Mesmo molde de "Editar vínculo" e "Editar perfil": linha de contexto com o título e o
  // caminho de volta, o formulário em seções e as ações presas ao pé da tela.
  return (
    <div className={styles.editContent}>
      <ContextBar
        currentAs="h1"
        back={{
          label: canReadRecord
            ? "Voltar para a ficha do paciente"
            : "Voltar para a lista de pacientes",
          to: returnTo,
        }}
        crumbs={[
          { label: "Pacientes", to: "/app/pacientes" },
          // Só quem lê o prontuário tem a ficha como destino.
          canReadRecord
            ? { label: patient.data.name, to: `/app/pacientes/${patientId}`, truncate: true }
            : { label: patient.data.name, truncate: true },
          { label: "Editar cadastro" },
        ]}
        action={
          // O médico agenda e chega às receitas pela ficha; para o restante da equipe o
          // cadastro é a única tela do paciente, então os dois caminhos saem daqui.
          staffOnly && (canSchedule || canViewPrescriptions) ? (
            <>
              {canSchedule ? (
                <ButtonLink
                  variant="secondary"
                  to={`/app/agenda/nova?patientId=${patientId}`}
                >
                  <CalendarPlus size={17} aria-hidden="true" />
                  Agendar consulta
                </ButtonLink>
              ) : null}
              {canViewPrescriptions ? (
                <ButtonLink variant="secondary" to={`/app/pacientes/${patientId}/receitas`}>
                  <ScrollText size={17} aria-hidden="true" />
                  Receitas
                </ButtonLink>
              ) : null}
            </>
          ) : undefined
        }
      />
      <PatientForm
        initialValue={toPatientFormValue(patient.data)}
        identityLead={
          <>
            <dl className={styles.medicalRecord}>
              <dt>Prontuário</dt>
              <dd>{formatMedicalRecord(patient.data.medicalRecordNumber)}</dd>
            </dl>
            <PatientPhotoField patient={patient.data} />
          </>
        }
        submitLabel="Salvar alterações"
        onSubmit={(values) => mutation.mutate(values)}
        onCancel={() => navigate(returnTo)}
        pending={mutation.isPending}
        serverError={
          mutation.isError
            ? mutation.error instanceof ApiError
              ? mutation.error.message
              : "Não foi possível salvar as alterações."
            : null
        }
      />
      {can(session, "ManageClinicMemberships") ||
      can(session, "ReadClinicalRecord") ? (
        <DoctorAccessPanel patientId={patientId} />
      ) : null}
    </div>
  );
}
